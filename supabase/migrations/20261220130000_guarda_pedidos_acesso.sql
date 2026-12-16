-- Guarda dos pedidos de acesso ao portal: 5 anos (decisão do gestor,
-- 16/12/2026). Os pedidos guardam nome, cargo e e-mail de pessoas (LGPD).
--
-- Passados 5 anos da decisão (ou do pedido, se nunca decidido), um
-- agendamento diário apaga o pedido e as cópias dele na auditoria. A
-- auditoria continua imutável para todo o resto: a exceção vale só para
-- linhas da tabela solicitacoes_acesso cujo pedido já não existe, e só
-- dentro da função de expurgo, que liga uma marca local da transação.
-- A conta criada na aprovação (empresa_usuarios) não muda: é o acesso em
-- uso, com ciclo próprio.

create or replace function public.auditoria_imutavel()
returns trigger language plpgsql
set search_path = public as $$
begin
  -- Única exceção: expurgo dos pedidos de acesso vencidos (apagar_pedidos_acesso_vencidos).
  -- Ifs aninhados: no gatilho de TRUNCATE (por instrução) não há OLD para ler.
  if tg_op = 'DELETE' and current_setting('cadex.expurgo_pedidos_acesso', true) = 'on' then
    if old.tabela = 'solicitacoes_acesso'
       and not exists (select 1 from public.solicitacoes_acesso s where s.id = old.registro_id) then
      return old;
    end if;
  end if;
  raise exception 'O registro de auditoria não pode ser alterado nem apagado.';
end;
$$;

revoke execute on function public.auditoria_imutavel() from public, anon, authenticated;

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
    perform set_config('cadex.expurgo_pedidos_acesso', 'on', true);
    delete from public.auditoria
     where tabela = 'solicitacoes_acesso' and registro_id = any(apagados);
    perform set_config('cadex.expurgo_pedidos_acesso', 'off', true);
  end if;
  return cardinality(apagados);
end $$;

revoke execute on function public.apagar_pedidos_acesso_vencidos() from public, anon, authenticated;

-- Agendamento diário, onde o pg_cron está disponível (Supabase).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema extensions;
    -- 03:20 em UTC = 00:20 em Brasília, logo depois da retenção das comunicações.
    perform cron.schedule('cadex-apagar-pedidos-acesso', '20 3 * * *',
      'select public.apagar_pedidos_acesso_vencidos()');
  end if;
end $$;
