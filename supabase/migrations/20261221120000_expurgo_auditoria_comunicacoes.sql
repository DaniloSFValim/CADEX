-- Expurgo, na auditoria, das cópias das comunicações de serviço e das
-- programações semanais vencidas (decisão do gestor, 16/12/2026).
--
-- A retenção diária (apagar_comunicacoes_vencidas, agendamento
-- cadex-apagar-comunicacoes) apaga a comunicação 5 anos depois do fim do
-- serviço, mas a auditoria guardava as cópias completas dela (responsável,
-- placas, local), inclusive a cópia feita pelo próprio apagamento. Agora a
-- mesma rotina apaga também essas cópias.
--
-- Critério: cópias de comunicação (ou programação) que já não existe e cujo
-- fim do serviço (ou fim da semana), no último estado registrado (a cópia
-- mais recente que traz a data; a do apagamento traz a linha inteira),
-- passou do prazo de 5 anos. Vale também para registros apagados antes por
-- servidores, que saem quando o prazo deles vence.
--
-- A auditoria continua imutável para todo o resto. A exceção, que antes era
-- só dos pedidos de acesso, passa a ser uma marca local com o nome da tabela
-- em expurgo (cadex.expurgo_auditoria): só apaga cópias dessa tabela, só de
-- registro que já não existe, e só dentro das funções de retenção, que não
-- são executáveis pela API.

create or replace function public.auditoria_imutavel()
returns trigger language plpgsql
set search_path = public as $$
begin
  -- Exceção: expurgo das retenções (apagar_pedidos_acesso_vencidos e apagar_comunicacoes_vencidas).
  -- Ifs aninhados: no gatilho de TRUNCATE (por instrução) não há OLD para ler.
  if tg_op = 'DELETE' then
    if old.tabela = current_setting('cadex.expurgo_auditoria', true) then
      if (old.tabela = 'solicitacoes_acesso'
            and not exists (select 1 from public.solicitacoes_acesso s where s.id = old.registro_id))
         or (old.tabela = 'comunicacoes_servico'
            and not exists (select 1 from public.comunicacoes_servico c where c.id = old.registro_id))
         or (old.tabela = 'programacoes_semanais'
            and not exists (select 1 from public.programacoes_semanais p where p.id = old.registro_id)) then
        return old;
      end if;
    end if;
  end if;
  raise exception 'O registro de auditoria não pode ser alterado nem apagado.';
end;
$$;

revoke execute on function public.auditoria_imutavel() from public, anon, authenticated;

-- A busca das cópias de um registro (expurgos e consultas por registro).
create index if not exists auditoria_tabela_registro_idx on public.auditoria (tabela, registro_id);

-- Pedidos de acesso: mesma regra, agora com a marca geral.
create or replace function public.apagar_pedidos_acesso_vencidos()
returns integer language plpgsql security definer
set search_path = public as $$
declare
  apagados uuid[];
begin
  with removidos as (
    delete from public.solicitacoes_acesso
     where coalesce(decidida_em, pedida_em) < now() - interval '5 years'
    returning id)
  select coalesce(array_agg(id), '{}') into apagados from removidos;

  if cardinality(apagados) > 0 then
    perform set_config('cadex.expurgo_auditoria', 'solicitacoes_acesso', true);
    delete from public.auditoria
     where tabela = 'solicitacoes_acesso' and registro_id = any(apagados);
    perform set_config('cadex.expurgo_auditoria', '', true);
  end if;
  return cardinality(apagados);
end $$;

revoke execute on function public.apagar_pedidos_acesso_vencidos() from public, anon, authenticated;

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

  -- Cópias na auditoria (inclusive as que os apagamentos acima acabaram de gravar).
  perform set_config('cadex.expurgo_auditoria', 'comunicacoes_servico', true);
  delete from public.auditoria a
   where a.tabela = 'comunicacoes_servico'
     and a.registro_id in (
       select u.registro_id from (
         select distinct on (x.registro_id) x.registro_id,
                coalesce(x.depois ->> 'fim_previsto', x.antes ->> 'fim_previsto')::date as fim
           from public.auditoria x
          where x.tabela = 'comunicacoes_servico' and x.registro_id is not null
            and coalesce(x.depois ->> 'fim_previsto', x.antes ->> 'fim_previsto') is not null
            and not exists (select 1 from public.comunicacoes_servico c where c.id = x.registro_id)
          order by x.registro_id, x.id desc) u
        where u.fim < limite);

  perform set_config('cadex.expurgo_auditoria', 'programacoes_semanais', true);
  delete from public.auditoria a
   where a.tabela = 'programacoes_semanais'
     and a.registro_id in (
       select u.registro_id from (
         select distinct on (x.registro_id) x.registro_id,
                coalesce(x.depois ->> 'semana_inicio', x.antes ->> 'semana_inicio')::date as semana
           from public.auditoria x
          where x.tabela = 'programacoes_semanais' and x.registro_id is not null
            and coalesce(x.depois ->> 'semana_inicio', x.antes ->> 'semana_inicio') is not null
            and not exists (select 1 from public.programacoes_semanais p where p.id = x.registro_id)
          order by x.registro_id, x.id desc) u
        where u.semana + 6 < limite);
  perform set_config('cadex.expurgo_auditoria', '', true);

  return apagadas;
end $$;

revoke execute on function public.apagar_comunicacoes_vencidas() from public, anon, authenticated;
