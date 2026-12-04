-- Registro de cada emissão do relatório fotográfico (RVC): hash, data/hora do servidor,
-- IP de origem, quem emitiu e dispositivo. Os dados vão para o rodapé de autenticação.
-- O IP é lido dos cabeçalhos da requisição (o navegador não conhece o próprio IP público).
create table public.vistoria_emissoes (
  id                 uuid primary key default gen_random_uuid(),
  vistoria_id        uuid not null references public.vistorias_ia(id) on delete cascade,
  hash               text not null check (hash ~ '^[0-9a-f]{64}$'),
  codigo_verificacao text not null unique,
  emitido_em         timestamptz not null default now(),
  ip                 text,
  user_agent         text,
  emitido_por        uuid not null,
  emissor_nome       text not null
);
create index vistoria_emissoes_vistoria on public.vistoria_emissoes (vistoria_id, emitido_em desc);

grant select on public.vistoria_emissoes to authenticated;
grant all on public.vistoria_emissoes to service_role;
alter table public.vistoria_emissoes enable row level security;
create policy vistoria_emissoes_gestor_le on public.vistoria_emissoes for select to authenticated
  using (public.is_gestor());
-- Sem política de inserção: só a função abaixo grava.

create function public.registrar_emissao_vistoria(_vistoria uuid, _hash text, _user_agent text default null)
returns table (emitido_em timestamptz, ip text, emissor_nome text, codigo_verificacao text)
language plpgsql security definer set search_path = public as $$
declare
  h json := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json;
  v_ip text := nullif(trim(split_part(coalesce(h ->> 'x-forwarded-for', h ->> 'cf-connecting-ip', h ->> 'x-real-ip', ''), ',', 1)), '');
  v_nome text;
  v_codigo text;
begin
  if not public.is_gestor() then raise exception 'Sem permissão para emitir relatório de vistoria'; end if;
  if not exists (select 1 from public.vistorias_ia where id = _vistoria) then raise exception 'Vistoria não encontrada'; end if;
  select s.nome into v_nome from public.servidores s where s.user_id = auth.uid();
  v_nome := coalesce(v_nome, auth.jwt() ->> 'email', 'Servidor');
  loop
    v_codigo := upper(substr(md5(gen_random_uuid()::text), 1, 4) || '-' || substr(md5(gen_random_uuid()::text), 1, 4));
    exit when not exists (select 1 from public.vistoria_emissoes e where e.codigo_verificacao = v_codigo);
  end loop;
  return query
    insert into public.vistoria_emissoes (vistoria_id, hash, codigo_verificacao, ip, user_agent, emitido_por, emissor_nome)
    values (_vistoria, lower(_hash), v_codigo, v_ip, left(_user_agent, 300), auth.uid(), v_nome)
    returning vistoria_emissoes.emitido_em, vistoria_emissoes.ip, vistoria_emissoes.emissor_nome, vistoria_emissoes.codigo_verificacao;
end $$;
revoke all on function public.registrar_emissao_vistoria(uuid, text, text) from public, anon;
grant execute on function public.registrar_emissao_vistoria(uuid, text, text) to authenticated;
