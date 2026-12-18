-- Serviço programado aceito até o dia do serviço, caminho do cabo com vários
-- pontos, ordem de serviço interna e permanência curta no mapa público
-- (decisões do gestor, 18/12/2026).
--
-- 1. Antecedência. O art. 17 da Resolução Conjunta nº 001/2026 manda registrar
--    o serviço "antes do deslocamento das equipes"; não fixa 24 horas. O CADEX
--    exigia 24 horas contadas da meia-noite do dia do serviço (na prática, o
--    registro até o fim do dia retrasado) e recusava todo serviço para o dia
--    seguinte, impedindo a empresa de cumprir a norma (cliente novo, serviço que
--    surge na véspera). Agora o serviço programado é aceito até o próprio dia de
--    início; comunicado_em continua gravando o momento exato do registro, que é a
--    prova de que ele veio antes ou depois da equipe na rua. Vale para o registro
--    avulso, para o item de programação (no envio, nenhum item pode ter começado
--    em dia anterior) e para a nova data de um adiamento.
--
-- 2. Caminho. "trajeto" guarda o roteiro do serviço (art. 17: "cronograma
--    georreferenciado e o roteiro"), por exemplo da caixa de emenda ao prédio,
--    dobrando esquinas: lista de 2 a 100 pontos [longitude, latitude] dentro da
--    faixa de Niterói. O gatilho arredonda a 6 casas e grava o primeiro e o último
--    ponto em inicio_*/fim_*, para as telas e consultas que só leem início e fim.
--    O caminho não muda depois do registro; o adiamento o copia.
--
-- 3. Mapa público (view comunicacoes_publicas): o serviço programado sai no fim
--    do dia seguinte ao último dia do serviço (antes, 7 dias depois do fim); a
--    emergência fica 24 horas contadas do registro no CADEX (antes, 15 dias do
--    fato), porque o registro chega até 72 horas depois do fato. A view ganha a
--    coluna trajeto no fim.
--
-- 4. Ordem de serviço. "ordem_servico" guarda o número da ordem de serviço
--    interna da empresa, a mesma que a equipe leva em campo (art. 25), para o
--    fiscal conferir o registro com o papel da equipe. Opcional; o adiamento a
--    copia. Não vai para a consulta pública, como placas e responsável.
--
-- Reversão: recriar csp_antes_de_gravar como em 20261225120000, enviar_programacao
-- como em 20261217120000, confirmar_execucao como em 20261219120000 e a view como
-- em 20261222120000 (drop view e create, sem trajeto); depois remover as colunas
-- trajeto e ordem_servico.

alter table public.comunicacoes_servico
  add column trajeto jsonb,
  add constraint csp_trajeto_forma check (
    trajeto is null or (jsonb_typeof(trajeto) = 'array' and jsonb_array_length(trajeto) between 2 and 100));

alter table public.comunicacoes_servico
  add column ordem_servico text check (ordem_servico is null or char_length(btrim(ordem_servico)) between 1 and 60);

comment on column public.comunicacoes_servico.ordem_servico is
  'Número da ordem de serviço interna da empresa (art. 25), a que a equipe leva em campo. Opcional; fora da consulta pública.';

comment on column public.comunicacoes_servico.trajeto is
  'Roteiro do serviço: [[lng, lat], ...] de 2 a 100 pontos em Niterói. Início e fim repetem o primeiro e o último ponto.';

create or replace function public.csp_antes_de_gravar()
returns trigger language plpgsql
security definer
set search_path = public as $$
declare
  placa text;
  ativa boolean;
  prog public.programacoes_semanais%rowtype;
  fuso constant text := 'America/Sao_Paulo';
  ponto jsonb;
  lng numeric;
  lat numeric;
  caminho jsonb := '[]'::jsonb;
begin
  new.responsavel := btrim(new.responsavel);
  new.local_servico := btrim(new.local_servico);
  new.descricao := btrim(new.descricao);
  new.tipo_servico := nullif(btrim(new.tipo_servico), '');
  new.protocolo_cisp := nullif(btrim(new.protocolo_cisp), '');
  new.execucao_motivo := nullif(btrim(new.execucao_motivo), '');
  new.ordem_servico := nullif(btrim(new.ordem_servico), '');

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
    if new.trajeto is distinct from old.trajeto then
      raise exception 'O caminho do serviço não pode ser alterado depois do registro.';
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
    -- Caminho: valida cada ponto, arredonda e repete as pontas em início e fim.
    if new.trajeto is not null then
      if jsonb_typeof(new.trajeto) <> 'array' or jsonb_array_length(new.trajeto) not between 2 and 100 then
        raise exception 'O caminho do serviço precisa ter de 2 a 100 pontos.';
      end if;
      for ponto in select value from jsonb_array_elements(new.trajeto) loop
        if jsonb_typeof(ponto) <> 'array' or jsonb_array_length(ponto) <> 2
           or jsonb_typeof(ponto -> 0) <> 'number' or jsonb_typeof(ponto -> 1) <> 'number' then
          raise exception 'Ponto do caminho inválido: use [longitude, latitude].';
        end if;
        lng := round((ponto ->> 0)::numeric, 6);
        lat := round((ponto ->> 1)::numeric, 6);
        if lat not between -23.10 and -22.75 or lng not between -43.25 and -42.85 then
          raise exception 'O caminho do serviço precisa ficar em Niterói.';
        end if;
        caminho := caminho || jsonb_build_array(jsonb_build_array(lng, lat));
      end loop;
      new.trajeto := caminho;
      new.inicio_lng := (caminho -> 0 ->> 0)::numeric;
      new.inicio_lat := (caminho -> 0 ->> 1)::numeric;
      new.fim_lng := (caminho -> -1 ->> 0)::numeric;
      new.fim_lat := (caminho -> -1 ->> 1)::numeric;
    end if;
    if new.inicio_lat is null or new.inicio_lng is null then
      raise exception 'Marque o local no mapa (ponto ou caminho).';
    end if;

    if new.tipo = 'programado' then
      -- Até o próprio dia do serviço em Niterói, antes de a equipe sair (art. 17).
      if new.inicio_previsto < (new.comunicado_em at time zone fuso)::date then
        raise exception 'Serviço programado precisa ser registrado até o dia do serviço, antes de a equipe sair. A data de início já passou.';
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

-- Envia a programação: fecha os itens, marca o prazo e torna os itens
-- públicos. Nenhum item pode ter começado em dia anterior ao envio.
create or replace function public.enviar_programacao(p_id uuid)
returns timestamptz language plpgsql security definer
set search_path = public as $$
declare
  v_empresa uuid := public.empresa_do_usuario();
  prog public.programacoes_semanais%rowtype;
  v_atrasado record;
  v_agora timestamptz := now();
begin
  if v_empresa is null then
    raise exception 'Acesso restrito ao portal das empresas.';
  end if;
  select * into prog from public.programacoes_semanais p
   where p.id = p_id and p.empresa_id = v_empresa
   for update;
  if prog.id is null then
    raise exception 'Programação semanal não encontrada.';
  end if;
  if prog.enviada_em is not null then
    raise exception 'Esta programação já foi enviada.';
  end if;

  select c.tipo_servico, c.local_servico, c.inicio_previsto into v_atrasado
    from public.comunicacoes_servico c
   where c.programacao_id = prog.id
     and c.inicio_previsto < (v_agora at time zone 'America/Sao_Paulo')::date
   order by c.inicio_previsto
   limit 1;
  if found then
    raise exception 'O serviço "%" em % começou em %, antes do envio. Remova-o da programação.',
      v_atrasado.tipo_servico, v_atrasado.local_servico, to_char(v_atrasado.inicio_previsto, 'DD/MM/YYYY');
  end if;

  update public.comunicacoes_servico
     set comunicado_em = v_agora
   where programacao_id = prog.id;

  update public.programacoes_semanais
     set enviada_em = v_agora,
         enviada_por = auth.uid(),
         fora_do_prazo = v_agora >= public.prazo_programacao(prog.semana_inicio),
         atualizado_em = v_agora
   where id = prog.id;
  return v_agora;
end $$;

revoke execute on function public.enviar_programacao(uuid) from public, anon;
grant execute on function public.enviar_programacao(uuid) to authenticated;

-- Confirmação de execução: o adiamento copia também o caminho e a ordem de serviço.
create or replace function public.confirmar_execucao(
  p_id uuid, p_execucao text, p_motivo text default null,
  p_novo_inicio date default null, p_novo_fim date default null)
returns uuid language plpgsql security definer
set search_path = public as $$
declare
  v_empresa uuid := public.empresa_do_usuario();
  c public.comunicacoes_servico%rowtype;
  v_nova uuid;
begin
  select * into c from public.comunicacoes_servico x where x.id = p_id for update;
  -- "is distinct from": servidor não tem empresa, e a comparação com nulo não pode deixar passar.
  if c.id is null or c.empresa_id is distinct from v_empresa then
    raise exception 'Comunicação não encontrada.';
  end if;
  if c.programacao_id is not null and not exists (
       select 1 from public.programacoes_semanais p where p.id = c.programacao_id and p.enviada_em is not null) then
    raise exception 'Envie a programação da semana antes de confirmar a execução.';
  end if;
  if p_execucao not in ('executada', 'cancelada', 'adiada') then
    raise exception 'Situação de execução inválida.';
  end if;
  if c.execucao <> 'prevista' then
    raise exception 'A execução deste serviço já foi confirmada e não pode ser alterada.';
  end if;

  if p_execucao = 'adiada' then
    if p_novo_inicio is null or p_novo_fim is null then
      raise exception 'Informe a nova data de início e de fim do serviço adiado.';
    end if;
    insert into public.comunicacoes_servico (
      empresa_id, tipo, tipo_servico, responsavel, placas, local_servico, descricao,
      inicio_previsto, fim_previsto, comunicado_em, registrado_por,
      inicio_lat, inicio_lng, fim_lat, fim_lng, trajeto, ordem_servico, remarcada_de)
    values (
      c.empresa_id, 'programado', c.tipo_servico, c.responsavel, c.placas, c.local_servico, c.descricao,
      p_novo_inicio, p_novo_fim, now(), auth.uid(),
      c.inicio_lat, c.inicio_lng, c.fim_lat, c.fim_lng, c.trajeto, c.ordem_servico, c.id)
    returning id into v_nova;
  end if;

  update public.comunicacoes_servico
     set execucao = p_execucao, execucao_motivo = p_motivo
   where id = c.id;
  return v_nova;
end $$;

revoke execute on function public.confirmar_execucao(uuid, text, text, date, date) from public, anon;
grant execute on function public.confirmar_execucao(uuid, text, text, date, date) to authenticated;

-- Mapa público: programado até o fim do dia seguinte ao fim; emergência por 24
-- horas do registro. Mesmas colunas, na mesma ordem, mais trajeto no fim.
create or replace view public.comunicacoes_publicas with (security_barrier = true) as
select
  c.id,
  c.tipo,
  e.razao_social,
  e.codigo_cadex,
  c.tipo_servico,
  c.descricao,
  c.local_servico,
  c.inicio_lat, c.inicio_lng, c.fim_lat, c.fim_lng,
  c.ocorrido_em,
  c.inicio_previsto,
  c.fim_previsto,
  c.comunicado_em,
  c.trajeto
from public.comunicacoes_servico c
join public.empresas e on e.id = c.empresa_id and not e.teste
     and public.situacao_efetiva(e.situacao, e.validade_ate) in ('deferida', 'apta')
where c.execucao not in ('cancelada', 'adiada')
  and (c.programacao_id is null or exists (
         select 1 from public.programacoes_semanais p
          where p.id = c.programacao_id and p.enviada_em is not null))
  and ((c.tipo = 'programado'
         and c.fim_previsto >= public.hoje_niteroi() - 1
         and c.inicio_previsto <= public.hoje_niteroi() + 15)
    or (c.tipo = 'emergencia'
         and c.comunicado_em >= now() - interval '24 hours'));

revoke all on public.comunicacoes_publicas from public, anon, authenticated;
grant select on public.comunicacoes_publicas to anon, authenticated;

comment on view public.comunicacoes_publicas is
  'Pública por desenho: roda com os direitos do dono (alerta security_definer_view aceito) para expor só serviços programados (até o fim do dia seguinte ao fim) e emergências (24 horas do registro) de empresas ativas e não-teste. Sem responsável, protocolo nem placas. Somente leitura.';
