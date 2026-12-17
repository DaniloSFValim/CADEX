-- Emergência exige o protocolo do CISP (Resolução Conjunta nº 001/2026).
--
-- A emergência é comunicada primeiro ao CISP pelo 153, quando a equipe sai
-- (art. 19); o registro no CADEX vem depois e traz o protocolo dessa ligação
-- (art. 20). Sem protocolo, o registro não prova a comunicação. Até aqui só a
-- tela exigia o campo; agora o banco também.
--
-- Duas camadas: o trigger recusa a inserção sem protocolo com uma mensagem
-- clara, e o CHECK impede que um UPDATE apague o protocolo depois (o trigger
-- converte texto em branco em null antes de o CHECK ser conferido). Em
-- 16/12/2026 a produção não tinha nenhuma comunicação gravada, então o CHECK
-- é validado de imediato.

alter table public.comunicacoes_servico
  add constraint csp_emergencia_tem_protocolo
  check (tipo <> 'emergencia' or protocolo_cisp is not null);

create or replace function public.csp_antes_de_gravar()
returns trigger language plpgsql
security definer
set search_path = public as $$
declare
  placa text;
  ativa boolean;
  prog public.programacoes_semanais%rowtype;
  fuso constant text := 'America/Sao_Paulo';
begin
  new.responsavel := btrim(new.responsavel);
  new.local_servico := btrim(new.local_servico);
  new.descricao := btrim(new.descricao);
  new.tipo_servico := nullif(btrim(new.tipo_servico), '');
  new.protocolo_cisp := nullif(btrim(new.protocolo_cisp), '');
  new.execucao_motivo := nullif(btrim(new.execucao_motivo), '');

  new.placas := array(
    select upper(regexp_replace(p, '[\s-]', '', 'g'))
    from unnest(new.placas) as p
  );
  foreach placa in array new.placas loop
    if placa !~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$' then
      raise exception 'Placa inválida: %. Use o padrão AAA0000 ou AAA0A00.', placa;
    end if;
  end loop;

  if tg_op = 'UPDATE' then
    -- O fato registrado não muda de modalidade, de data, de empresa nem de programação.
    if new.tipo is distinct from old.tipo or new.ocorrido_em is distinct from old.ocorrido_em then
      raise exception 'Tipo e data do fato não podem ser alterados depois do registro.';
    end if;
    if new.empresa_id is distinct from old.empresa_id
       or new.programacao_id is distinct from old.programacao_id
       or new.remarcada_de is distinct from old.remarcada_de then
      raise exception 'Empresa, programação e remarcação não podem ser alteradas depois do registro.';
    end if;

    -- Confirmação de execução: uma vez, definitiva, com data e autor do sistema.
    if old.execucao <> 'prevista' then
      if new.execucao is distinct from old.execucao
         or new.execucao_em is distinct from old.execucao_em
         or new.execucao_por is distinct from old.execucao_por
         or new.execucao_motivo is distinct from old.execucao_motivo then
        raise exception 'A execução deste serviço já foi confirmada e não pode ser alterada.';
      end if;
    elsif new.execucao <> 'prevista' then
      if new.tipo <> 'programado' then
        raise exception 'Só serviço programado tem confirmação de execução.';
      end if;
      if new.execucao = 'executada' and new.inicio_previsto > public.hoje_niteroi() then
        raise exception 'Serviço que ainda não começou não pode ser confirmado como executado.';
      end if;
      if new.execucao in ('cancelada', 'adiada') and new.execucao_motivo is null then
        raise exception 'Informe o motivo do cancelamento ou do adiamento.';
      end if;
      new.execucao_em := now();
      new.execucao_por := auth.uid();
    else
      new.execucao_em := null;
      new.execucao_por := null;
      new.execucao_motivo := null;
    end if;
  end if;

  if tg_op = 'INSERT' then
    select e.ativa into ativa from public.empresas e where e.id = new.empresa_id;
    if not coalesce(ativa, false) then
      raise exception 'Só empresas cadastradas e ativas no CADEX podem comunicar serviço.';
    end if;
    if new.tipo_servico is null then
      raise exception 'Informe o tipo de serviço.';
    end if;
    if new.inicio_lat is null or new.inicio_lng is null then
      raise exception 'Marque o local no mapa (ponto ou trecho).';
    end if;

    if new.tipo = 'programado' then
      -- 24 horas de antecedência, contadas do início do dia do serviço em Niterói.
      if new.comunicado_em > ((new.inicio_previsto::timestamp at time zone fuso) - interval '24 hours') then
        raise exception 'Serviço programado precisa ser registrado com 24 horas de antecedência.';
      end if;
      new.execucao := 'prevista';
      new.execucao_em := null;
      new.execucao_por := null;
      new.execucao_motivo := null;

      if new.programacao_id is not null then
        select * into prog from public.programacoes_semanais p where p.id = new.programacao_id;
        if prog.id is null or prog.empresa_id <> new.empresa_id then
          raise exception 'Programação semanal não encontrada para esta empresa.';
        end if;
        if prog.enviada_em is not null then
          raise exception 'A programação desta semana já foi enviada. Comunique o serviço fora da programação.';
        end if;
        if new.inicio_previsto not between prog.semana_inicio and prog.semana_inicio + 6 then
          raise exception 'O início do serviço precisa estar na semana da programação (% a %).',
            to_char(prog.semana_inicio, 'DD/MM/YYYY'), to_char(prog.semana_inicio + 6, 'DD/MM/YYYY');
        end if;
      end if;
    else
      -- Emergência: o registro é posterior ao fato, dentro de 72 horas, e
      -- traz o protocolo da comunicação ao CISP (153).
      if new.programacao_id is not null then
        raise exception 'Emergência não entra na programação semanal.';
      end if;
      if new.ocorrido_em > now() then
        raise exception 'A data e hora da emergência não podem estar no futuro.';
      end if;
      if now() - new.ocorrido_em > interval '72 hours' then
        raise exception 'Emergência precisa ser registrada em até 72 horas do fato.';
      end if;
      if new.protocolo_cisp is null then
        raise exception 'Informe o protocolo do CISP. A emergência é comunicada primeiro ao 153; o CADEX só registra depois.';
      end if;
      new.comunicado_em := now();
      new.inicio_previsto := (new.ocorrido_em at time zone fuso)::date;
      new.execucao := 'executada';
      new.execucao_em := now();
      new.execucao_por := auth.uid();
      new.execucao_motivo := null;
    end if;
  end if;

  if new.fim_previsto < new.inicio_previsto then
    raise exception 'A data de fim não pode ser anterior ao início.';
  end if;

  new.atualizado_em := now();
  return new;
end $$;
