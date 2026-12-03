-- =====================================================================
-- CADEX — Vistoria assistida por IA.
--
-- O fiscal (gestor/SECONSER, com verificação em duas etapas) envia descrição
-- e fotos de qualquer vistoria (obra licenciada, obra sem licença, denúncia,
-- rotina, pós-obra ou outra). A licença é opcional: quando informada, a
-- função `vistoria-ia` compara com ela; sem licença, avalia pelo local e pelas
-- regras gerais. O relatório é apoio à decisão do fiscal: não é ato oficial
-- nem altera licenças.
--
-- Fotos ficam no bucket privado `vistorias`, em `<licenca_id>/<arquivo>` ou,
-- sem licença, em `avulsas/<arquivo>`.
-- O navegador só cria o pedido; quem grava o relatório é a função, com a
-- chave de serviço.
--
-- Reversão: remover a tabela vistorias_ia, as funções e políticas abaixo e o
-- bucket `vistorias` (depois de apagar os arquivos).
-- =====================================================================

create table public.vistorias_ia (
  id           uuid primary key default extensions.gen_random_uuid(),
  tipo         text not null default 'obra_licenciada'
                 check (tipo in ('obra_licenciada', 'obra_sem_licenca', 'denuncia', 'rotina', 'pos_obra', 'outra')),
  licenca_id   uuid references public.licencas(id) on delete restrict,
  local        text check (local is null or char_length(btrim(local)) between 3 and 300),
  descricao    text not null check (char_length(btrim(descricao)) between 10 and 4000),
  fotos        text[] not null default '{}' check (cardinality(fotos) <= 6),
  status       text not null default 'processando' check (status in ('processando', 'concluida', 'falhou')),
  relatorio    jsonb check (relatorio is null or jsonb_typeof(relatorio) = 'object'),
  modelo       text,
  erro         text,
  criado_por   uuid not null default auth.uid(),
  criado_em    timestamptz not null default now(),
  concluido_em timestamptz,
  -- Sem licença, o local é o que identifica a vistoria.
  constraint vistorias_ia_licenca_ou_local check (licenca_id is not null or local is not null),
  constraint vistorias_ia_obra_licenciada_tem_licenca check (tipo <> 'obra_licenciada' or licenca_id is not null)
);

create index vistorias_ia_licenca_idx on public.vistorias_ia (licenca_id, criado_em desc) where licenca_id is not null;
create index vistorias_ia_criado_idx on public.vistorias_ia (criado_em desc);

-- Pedido nasce sempre "processando", sem relatório, em nome de quem pediu, e
-- só com fotos da pasta da licença (ou `avulsas/` quando não há licença).
create or replace function public.vistorias_ia_antes_de_inserir()
returns trigger language plpgsql
set search_path = public as $$
declare
  f text;
  pasta text;
begin
  new.status := 'processando';
  new.relatorio := null;
  new.modelo := null;
  new.erro := null;
  new.concluido_em := null;
  new.criado_em := now();
  new.criado_por := coalesce(auth.uid(), new.criado_por);
  pasta := coalesce(new.licenca_id::text, 'avulsas');
  foreach f in array new.fotos loop
    if f !~ ('^' || pasta || '/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$') then
      raise exception 'Foto fora da pasta da vistoria: %', f;
    end if;
  end loop;
  return new;
end $$;

revoke execute on function public.vistorias_ia_antes_de_inserir() from public, anon, authenticated;

create trigger vistorias_ia_antes_de_inserir
  before insert on public.vistorias_ia
  for each row execute function public.vistorias_ia_antes_de_inserir();

revoke all on public.vistorias_ia from public, anon, authenticated;
grant select, insert on public.vistorias_ia to authenticated;
alter table public.vistorias_ia enable row level security;

create policy vistorias_ia_gestor_le on public.vistorias_ia
  for select to authenticated using (public.is_gestor());
create policy vistorias_ia_gestor_cria on public.vistorias_ia
  for insert to authenticated with check (public.is_gestor() and criado_por = auth.uid());

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on public.vistorias_ia to service_role;
  end if;
end $$;

do $$
begin
  if not exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    raise notice 'Schema storage ausente — bucket de vistorias não criado (execução fora do Supabase).';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('vistorias', 'vistorias', false, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do nothing;

  execute 'drop policy if exists vistorias_gestor on storage.objects';
  execute $p$
    create policy vistorias_gestor on storage.objects for all to authenticated
      using (bucket_id = 'vistorias' and public.is_gestor())
      with check (bucket_id = 'vistorias' and public.is_gestor())
  $p$;
end $$;
