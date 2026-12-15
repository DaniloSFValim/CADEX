-- =====================================================================
-- CADEX — programação semanal de serviços (empresas de telecom).
--
-- 1. A empresa monta a programação da semana seguinte (segunda a domingo)
--    e a envia até quinta-feira, 23h59 de Brasília. Envio depois disso é
--    aceito e fica marcado "fora do prazo". Programação vazia vale como
--    declaração de que não haverá serviço na semana.
-- 2. Cada item da programação É a comunicação de serviço programado
--    (comunicacoes_servico, programacao_id preenchido). Enquanto a
--    programação não é enviada, os itens são rascunho: não aparecem no mapa
--    público e a empresa pode removê-los. Ao enviar, comunicado_em passa a
--    ser o momento do envio e cada item continua exigindo 24 horas de
--    antecedência. Comunicação avulsa (programacao_id nulo) continua
--    possível e é "fora da programação".
-- 3. Depois do fim previsto, a empresa confirma cada serviço programado
--    em até 2 dias úteis (segunda a sexta; sem tabela de feriados): executado,
--    cancelado ou adiado (com nova data, que gera nova comunicação ligada à
--    original por remarcada_de). Sem confirmação no prazo, o item fica
--    pendente para o gestor e o CISP. A confirmação é definitiva.
-- 4. Retenção: as comunicações passam a ser guardadas por 5 anos após o fim
--    do serviço (antes: 30 dias). A janela do mapa público não muda.
--
-- Escrita da empresa só por funções (abrir, enviar, remover rascunho,
-- confirmar), que conferem a empresa do usuário no corpo.
--
-- Reversão: voltar csp_antes_de_gravar, comunicacoes_publicas e
-- apagar_comunicacoes_vencidas às versões de 20261128120000 e
-- 20261121120000; remover as funções novas, as colunas novas de
-- comunicacoes_servico e a tabela programacoes_semanais.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Prazos
-- ---------------------------------------------------------------------

-- Soma dias úteis (segunda a sexta) a uma data. Sem feriados: o CADEX não
-- tem calendário oficial; um feriado no meio do prazo não o estende.
create or replace function public.dia_util_mais(p_dia date, p_dias integer)
returns date language plpgsql immutable
set search_path = public as $$
declare
  d date := p_dia;
  n integer := 0;
begin
  while n < p_dias loop
    d := d + 1;
    if extract(isodow from d) < 6 then
      n := n + 1;
    end if;
  end loop;
  return d;
end $$;

-- Prazo de envio da programação da semana que começa em p_semana (segunda):
-- quinta-feira anterior, 23h59min59s de Brasília, ou seja, o instante em que
-- começa a sexta-feira anterior.
create or replace function public.prazo_programacao(p_semana date)
returns timestamptz language sql stable
set search_path = public as $$
  select (p_semana - 3)::timestamp at time zone 'America/Sao_Paulo'
$$;

-- Segunda-feira da semana de hoje, em Niterói.
create or replace function public.semana_atual_niteroi()
returns date language sql stable
set search_path = public as $$
  select public.hoje_niteroi() - (extract(isodow from public.hoje_niteroi())::integer - 1)
$$;

grant execute on function public.dia_util_mais(date, integer) to anon, authenticated;
grant execute on function public.prazo_programacao(date) to anon, authenticated;
grant execute on function public.semana_atual_niteroi() to anon, authenticated;

-- ---------------------------------------------------------------------
-- Programação semanal
-- ---------------------------------------------------------------------
create table public.programacoes_semanais (
  id             uuid primary key default extensions.gen_random_uuid(),
  empresa_id     uuid not null references public.empresas(id) on delete restrict,
  semana_inicio  date not null check (extract(isodow from semana_inicio) = 1),
  aberta_em      timestamptz not null default now(),
  aberta_por     uuid default auth.uid(),
  enviada_em     timestamptz,
  enviada_por    uuid,
  fora_do_prazo  boolean,
  atualizado_em  timestamptz not null default now(),
  constraint programacoes_semanais_unica unique (empresa_id, semana_inicio),
  constraint programacoes_semanais_envio check (
    (enviada_em is null and fora_do_prazo is null and enviada_por is null)
    or (enviada_em is not null and fora_do_prazo is not null))
);

comment on table public.programacoes_semanais is
  'Programação semanal de serviços de uma empresa de telecom. Itens em comunicacoes_servico (programacao_id). Escrita só pelas funções abrir_programacao e enviar_programacao.';

create index programacoes_semanais_semana_idx on public.programacoes_semanais (semana_inicio);

create trigger zz_auditoria after insert or update on public.programacoes_semanais
  for each row execute function public.registrar_auditoria();
create trigger zz_auditoria_exclusao after delete on public.programacoes_semanais
  for each row execute function public.registrar_auditoria();

alter table public.programacoes_semanais enable row level security;
revoke all on public.programacoes_semanais from public, anon, authenticated;
grant select on public.programacoes_semanais to authenticated;
create policy ps_ler on public.programacoes_semanais for select to authenticated
  using ((select public.is_servidor()) or empresa_id = (select public.empresa_do_usuario()));

-- ---------------------------------------------------------------------
-- Comunicações: vínculo com a programação e confirmação de execução
-- ---------------------------------------------------------------------
alter table public.comunicacoes_servico
  add column programacao_id  uuid references public.programacoes_semanais(id) on delete restrict,
  add column execucao        text not null default 'prevista'
    check (execucao in ('prevista', 'executada', 'cancelada', 'adiada')),
  add column execucao_em     timestamptz,
  add column execucao_por    uuid,
  add column execucao_motivo text,
  add column remarcada_de    uuid unique references public.comunicacoes_servico(id) on delete set null,
  -- Último dia para confirmar a execução: 2 dias úteis depois do fim previsto.
  add column confirmar_ate   date generated always as (public.dia_util_mais(fim_previsto, 2)) stored;

alter table public.comunicacoes_servico
  add constraint csp_execucao_registrada check (execucao = 'prevista' or execucao_em is not null),
  add constraint csp_execucao_motivo check (
    execucao not in ('cancelada', 'adiada') or coalesce(btrim(execucao_motivo), '') <> '');

create index comunicacoes_servico_programacao_idx on public.comunicacoes_servico (programacao_id);
create index comunicacoes_servico_pendentes_idx on public.comunicacoes_servico (confirmar_ate)
  where execucao = 'prevista' and tipo = 'programado';

-- Emergência é registrada depois do fato: já nasce executada. Backfill sem
-- gatilhos (não há o que validar nem auditar numa marcação derivada).
alter table public.comunicacoes_servico disable trigger user;
update public.comunicacoes_servico
   set execucao = 'executada', execucao_em = comunicado_em
 where tipo = 'emergencia';
alter table public.comunicacoes_servico enable trigger user;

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
      -- Emergência: o registro é posterior ao fato, dentro de 72 horas.
      if new.programacao_id is not null then
        raise exception 'Emergência não entra na programação semanal.';
      end if;
      if new.ocorrido_em > now() then
        raise exception 'A data e hora da emergência não podem estar no futuro.';
      end if;
      if now() - new.ocorrido_em > interval '72 hours' then
        raise exception 'Emergência precisa ser registrada em até 72 horas do fato.';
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

-- ---------------------------------------------------------------------
-- Funções da empresa (portal). Conferem a empresa do usuário no corpo.
-- ---------------------------------------------------------------------

-- Abre (ou devolve) a programação da semana. Aceita da semana atual (envio
-- atrasado) até quatro semanas à frente. Só empresas de telecom.
create or replace function public.abrir_programacao(p_semana date)
returns uuid language plpgsql security definer
set search_path = public as $$
declare
  v_empresa uuid := public.empresa_do_usuario();
  v_id uuid;
  v_atual date := public.semana_atual_niteroi();
begin
  if v_empresa is null then
    raise exception 'Acesso restrito ao portal das empresas.';
  end if;
  if not exists (select 1 from public.empresas e where e.id = v_empresa and 'telecom' = any(e.setores)) then
    raise exception 'A programação semanal é só para empresas de telecomunicações.';
  end if;
  if p_semana is null or extract(isodow from p_semana) <> 1 then
    raise exception 'A semana da programação começa numa segunda-feira.';
  end if;
  if p_semana < v_atual or p_semana > v_atual + 28 then
    raise exception 'Escolha a semana atual ou uma das próximas quatro.';
  end if;

  insert into public.programacoes_semanais (empresa_id, semana_inicio, aberta_por)
  values (v_empresa, p_semana, auth.uid())
  on conflict (empresa_id, semana_inicio) do nothing
  returning id into v_id;
  if v_id is null then
    select p.id into v_id from public.programacoes_semanais p
     where p.empresa_id = v_empresa and p.semana_inicio = p_semana;
  end if;
  return v_id;
end $$;

-- Envia a programação: fecha os itens, marca o prazo e torna os itens
-- públicos. Cada item precisa ainda ter 24 horas de antecedência.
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
     and v_agora > ((c.inicio_previsto::timestamp at time zone 'America/Sao_Paulo') - interval '24 hours')
   order by c.inicio_previsto
   limit 1;
  if found then
    raise exception 'O serviço "%" em % começa em %, com menos de 24 horas. Remova-o da programação.',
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

-- Remove um item de programação ainda não enviada (rascunho).
create or replace function public.remover_item_programacao(p_id uuid)
returns void language plpgsql security definer
set search_path = public as $$
declare
  v_empresa uuid := public.empresa_do_usuario();
begin
  if v_empresa is null then
    raise exception 'Acesso restrito ao portal das empresas.';
  end if;
  delete from public.comunicacoes_servico c
   using public.programacoes_semanais p
   where c.id = p_id
     and p.id = c.programacao_id
     and p.empresa_id = v_empresa
     and c.empresa_id = v_empresa
     and p.enviada_em is null;
  if not found then
    raise exception 'Só itens de programação ainda não enviada podem ser removidos.';
  end if;
end $$;

-- Confirma a execução de um serviço programado: executada, cancelada ou
-- adiada. No adiamento, cria a nova comunicação (fora da programação,
-- ligada à original) e devolve o id dela. A empresa confirma os próprios
-- serviços; o gestor, qualquer um.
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
  -- "is distinct from": sem empresa do usuário (servidor), a comparação daria
  -- nulo e deixaria passar quem não é gestor.
  if c.id is null or (c.empresa_id is distinct from v_empresa and not public.is_gestor()) then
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
      inicio_lat, inicio_lng, fim_lat, fim_lng, remarcada_de)
    values (
      c.empresa_id, 'programado', c.tipo_servico, c.responsavel, c.placas, c.local_servico, c.descricao,
      p_novo_inicio, p_novo_fim, now(), auth.uid(),
      c.inicio_lat, c.inicio_lng, c.fim_lat, c.fim_lng, c.id)
    returning id into v_nova;
  end if;

  update public.comunicacoes_servico
     set execucao = p_execucao, execucao_motivo = p_motivo
   where id = c.id;
  return v_nova;
end $$;

-- Painel do servidor: situação da programação de cada empresa de telecom
-- ativa numa semana (enviou, quando, se no prazo, quantos itens e quantas
-- confirmações vencidas). Só para servidores.
create or replace function public.painel_programacao(p_semana date)
returns table (
  empresa_id uuid, razao_social text, codigo_cadex text, com_acesso boolean,
  programacao_id uuid, enviada_em timestamptz, fora_do_prazo boolean, prazo timestamptz,
  itens integer, confirmacoes_vencidas integer)
language plpgsql stable security definer
set search_path = public as $$
begin
  if not public.is_servidor() then
    raise exception 'Acesso restrito a servidores.';
  end if;
  if p_semana is null or extract(isodow from p_semana) <> 1 then
    raise exception 'A semana da programação começa numa segunda-feira.';
  end if;
  return query
  select e.id, e.razao_social, e.codigo_cadex,
         exists (select 1 from public.empresa_usuarios u where u.empresa_id = e.id and u.ativo),
         p.id, p.enviada_em, p.fora_do_prazo, public.prazo_programacao(p_semana),
         (select count(*)::integer from public.comunicacoes_servico c where c.programacao_id = p.id),
         (select count(*)::integer from public.comunicacoes_servico c
           where c.programacao_id = p.id and c.execucao = 'prevista'
             and c.confirmar_ate < public.hoje_niteroi())
    from public.empresas e
    left join public.programacoes_semanais p on p.empresa_id = e.id and p.semana_inicio = p_semana
   where (e.ativa and not e.teste and 'telecom' = any(e.setores)) or p.id is not null
   order by e.razao_social;
end $$;

revoke execute on function public.abrir_programacao(date) from public, anon;
revoke execute on function public.enviar_programacao(uuid) from public, anon;
revoke execute on function public.remover_item_programacao(uuid) from public, anon;
revoke execute on function public.confirmar_execucao(uuid, text, text, date, date) from public, anon;
revoke execute on function public.painel_programacao(date) from public, anon;
grant execute on function public.abrir_programacao(date) to authenticated;
grant execute on function public.enviar_programacao(uuid) to authenticated;
grant execute on function public.remover_item_programacao(uuid) to authenticated;
grant execute on function public.confirmar_execucao(uuid, text, text, date, date) to authenticated;
grant execute on function public.painel_programacao(date) to authenticated;

-- ---------------------------------------------------------------------
-- Mapa público: sem rascunho de programação, sem cancelado nem adiado
-- (o adiado aparece pela nova comunicação). Mesmas colunas e janela.
-- ---------------------------------------------------------------------
create or replace view public.comunicacoes_publicas with (security_barrier = true) as
select
  c.id,
  c.tipo,
  e.razao_social,
  e.codigo_cadex,
  c.tipo_servico,
  c.descricao,
  c.local_servico,
  c.placas,
  c.inicio_lat, c.inicio_lng, c.fim_lat, c.fim_lng,
  c.ocorrido_em,
  c.inicio_previsto,
  c.fim_previsto,
  c.comunicado_em
from public.comunicacoes_servico c
join public.empresas e on e.id = c.empresa_id and not e.teste
     and public.situacao_efetiva(e.situacao, e.validade_ate) in ('deferida', 'apta')
where c.execucao not in ('cancelada', 'adiada')
  and (c.programacao_id is null or exists (
         select 1 from public.programacoes_semanais p
          where p.id = c.programacao_id and p.enviada_em is not null))
  and ((c.tipo = 'programado'
         and c.fim_previsto >= public.hoje_niteroi() - 7
         and c.inicio_previsto <= public.hoje_niteroi() + 15)
    or (c.tipo = 'emergencia'
         and c.fim_previsto >= public.hoje_niteroi() - 15
         and c.inicio_previsto <= public.hoje_niteroi()));

-- ---------------------------------------------------------------------
-- Retenção: 5 anos depois do fim do serviço (o agendamento diário
-- cadex-apagar-comunicacoes continua chamando esta função).
-- ---------------------------------------------------------------------
create or replace function public.apagar_comunicacoes_vencidas()
returns integer language plpgsql security definer
set search_path = public as $$
declare
  limite date := (public.hoje_niteroi() - interval '5 years')::date;
  apagadas integer;
begin
  delete from public.comunicacoes_servico
   where fim_previsto < limite;
  get diagnostics apagadas = row_count;

  delete from public.programacoes_semanais p
   where p.semana_inicio + 6 < limite
     and not exists (select 1 from public.comunicacoes_servico c where c.programacao_id = p.id);
  return apagadas;
end $$;

revoke execute on function public.apagar_comunicacoes_vencidas() from public, anon, authenticated;
