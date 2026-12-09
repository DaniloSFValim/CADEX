-- =====================================================================
-- Avisos públicos (banner da página inicial): só gestor grava; o público
-- lê só o que está no período e não encerrado; link só interno.
-- =====================================================================
begin;

create or replace function pg_temp.assert(p_cond boolean, p_msg text)
returns void language plpgsql as $$
begin
  if not coalesce(p_cond, false) then raise exception 'ASSERT FALHOU: %', p_msg; end if;
end;
$$;

create or replace function pg_temp.recusa(p_sql text, p_msg text)
returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'ASSERT FALHOU: %', p_msg;
exception
  when raise_exception then
    if sqlerrm like 'ASSERT%' then raise; end if;
  when check_violation or insufficient_privilege then null;
end;
$$;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-000000000a01', 'gestor.avisos@niteroi.test'),
  ('00000000-0000-4000-8000-000000000a02', 'cisp.avisos@niteroi.test');
insert into servidores (user_id, nome, papel) values
  ('00000000-0000-4000-8000-000000000a01', 'Gestora Avisos', 'gestor'),
  ('00000000-0000-4000-8000-000000000a02', 'Operador Avisos', 'cisp');

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'cadex_test_app') then
    create role cadex_test_app nologin nosuperuser nobypassrls;
  end if;
end $$;
grant authenticated to cadex_test_app;

create temporary table ids (k text primary key, v uuid) on commit drop;
grant select, insert on ids to cadex_test_app;

-- Gestor publica: um no ar, um futuro, um já vencido (gravado direto, como histórico).
set local role cadex_test_app;
select set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000000a01', true);
do $$
declare v uuid;
begin
  insert into public.avisos_publicos (titulo, texto, nivel, inicio, fim, link)
    values ('  Interdição na Rua A  ', 'Faixa da direita fechada para obra de drenagem.', 'atencao', now() - interval '1 hour', now() + interval '2 days', '/consulta/mapa')
    returning id into v;
  insert into ids values ('no_ar', v);
  perform pg_temp.assert((select titulo from public.avisos_publicos where id = v) = 'Interdição na Rua A', 'título não foi aparado');

  insert into public.avisos_publicos (titulo, texto, inicio, fim)
    values ('Obra futura', 'Começa na semana que vem.', now() + interval '5 days', now() + interval '6 days')
    returning id into v;
  insert into ids values ('futuro', v);

  -- Regras de conteúdo.
  perform pg_temp.recusa($q$insert into public.avisos_publicos (titulo, texto, fim, link) values ('Link externo', 'Texto válido.', now() + interval '1 day', 'https://exemplo.com')$q$, 'link externo aceito');
  perform pg_temp.recusa($q$insert into public.avisos_publicos (titulo, texto, fim, link) values ('Link de outro domínio', 'Texto válido.', now() + interval '1 day', '//exemplo.com/x')$q$, 'link "//" aceito');
  perform pg_temp.recusa($q$insert into public.avisos_publicos (titulo, texto, fim, link) values ('Link com script', 'Texto válido.', now() + interval '1 day', '/x javascript:alert(1)')$q$, 'link com espaço aceito');
  perform pg_temp.recusa($q$insert into public.avisos_publicos (titulo, texto, inicio, fim) values ('Período invertido', 'Texto válido.', now(), now() - interval '1 hour')$q$, 'fim antes do início aceito');
  perform pg_temp.recusa($q$insert into public.avisos_publicos (titulo, texto, inicio, fim) values ('Longo demais', 'Texto válido.', now(), now() + interval '91 days')$q$, 'período acima de 90 dias aceito');
  perform pg_temp.recusa($q$insert into public.avisos_publicos (titulo, texto, fim, nivel) values ('Nível', 'Texto válido.', now() + interval '1 day', 'critico')$q$, 'nível desconhecido aceito');
  perform pg_temp.recusa($q$insert into public.avisos_publicos (titulo, texto, fim) values ('ab', 'Texto válido.', now() + interval '1 day')$q$, 'título curto demais aceito');
  perform pg_temp.recusa($q$delete from public.avisos_publicos$q$, 'gestor conseguiu excluir aviso');
end $$;

-- O gestor vê todos, inclusive o futuro.
select pg_temp.assert((select count(*) from public.avisos_publicos) = 2, 'gestor não vê todos os avisos');

-- CISP (servidor sem papel de gestor) não grava e só vê o que está no ar.
select set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000000a02', true);
select pg_temp.recusa($q$insert into public.avisos_publicos (titulo, texto, fim) values ('Sem permissão', 'Texto válido.', now() + interval '1 day')$q$, 'CISP publicou aviso');
select pg_temp.assert((select count(*) from public.avisos_publicos) = 1, 'CISP vê aviso fora do período');
update public.avisos_publicos set titulo = 'Mudado pelo CISP' where id = (select v from ids where k = 'no_ar');
reset role;
select pg_temp.assert((select titulo from public.avisos_publicos where id = (select v from ids where k = 'no_ar')) = 'Interdição na Rua A', 'CISP editou aviso');

-- Gestor sem MFA (aal1) não grava.
set local role cadex_test_app;
select set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000000a01', true);
select set_config('cadex.test_aal', 'aal1', true);
select pg_temp.recusa($q$insert into public.avisos_publicos (titulo, texto, fim) values ('Sem MFA', 'Texto válido.', now() + interval '1 day')$q$, 'gestor sem MFA publicou aviso');
select set_config('cadex.test_aal', '', true);

-- Público (anon): só o aviso no ar; não grava.
reset role;
set local role anon;
select set_config('cadex.test_user_id', '', true);
select pg_temp.assert((select count(*) from public.avisos_publicos) = 1, 'público vê aviso fora do período');
select pg_temp.assert((select titulo from public.avisos_publicos) = 'Interdição na Rua A', 'público não vê o aviso no ar');
select pg_temp.recusa($q$insert into public.avisos_publicos (titulo, texto, fim) values ('Anônimo', 'Texto válido.', now() + interval '1 day')$q$, 'anônimo publicou aviso');

-- Gestor encerra: some do público, registra a hora do banco e não se edita mais.
reset role;
set local role cadex_test_app;
select set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000000a01', true);
update public.avisos_publicos set encerrado_em = timestamptz '2000-01-01' where id = (select v from ids where k = 'no_ar');
select pg_temp.assert((select encerrado_em > now() - interval '1 minute' from public.avisos_publicos where id = (select v from ids where k = 'no_ar')), 'encerramento não usou a hora do banco');
do $$
begin
  update public.avisos_publicos set titulo = 'Reaberto' where id = (select v from ids where k = 'no_ar');
  raise exception 'ASSERT FALHOU: aviso encerrado foi editado';
exception when raise_exception then
  if sqlerrm like 'ASSERT%' then raise; end if;
end $$;
reset role;
set local role anon;
select set_config('cadex.test_user_id', '', true);
select pg_temp.assert((select count(*) from public.avisos_publicos) = 0, 'aviso encerrado continua público');

-- Auditoria registrou criação e encerramento.
reset role;
select pg_temp.assert((select count(*) from public.auditoria where tabela = 'avisos_publicos') >= 3, 'auditoria não registrou os avisos');

rollback;
