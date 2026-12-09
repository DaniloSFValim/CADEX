-- =====================================================================
-- CADEX — Avisos públicos (banner da página inicial).
--
-- O gestor redige um aviso curto (interdição, desvio, obra pública,
-- serviço que afeta a cidade) com período obrigatório. Fora do período,
-- ou depois de encerrado, o aviso some da página pública sozinho.
--
-- * Leitura pública só do que está no ar: a política filtra pelo período,
--   então a tabela não precisa de visão nem de função security definer.
-- * Só gestor (com MFA, via is_gestor) cria, edita e encerra. Não há
--   exclusão: o registro fica, e a auditoria guarda quem fez o quê.
-- * O link, quando existe, é um caminho do próprio CADEX ("/licenca/..."),
--   nunca um endereço externo: o banner não pode mandar o cidadão para
--   fora em nome da Prefeitura.
-- =====================================================================

create table public.avisos_publicos (
  id            uuid primary key default gen_random_uuid(),
  titulo        text not null check (char_length(btrim(titulo)) between 3 and 90),
  texto         text not null check (char_length(btrim(texto)) between 3 and 400),
  nivel         text not null default 'informativo' check (nivel in ('informativo', 'atencao', 'urgente')),
  inicio        timestamptz not null default now(),
  fim           timestamptz not null,
  link          text check (link is null or (char_length(link) <= 200 and link ~ '^/([A-Za-z0-9._~-][A-Za-z0-9._~/?=&%#-]*)?$')),
  encerrado_em  timestamptz,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint avisos_publicos_periodo check (fim > inicio and fim <= inicio + interval '90 days')
);

comment on table public.avisos_publicos is
  'Banner da página inicial. Público lê só o que está no período e não encerrado; só gestor grava. Sem exclusão.';

create index avisos_publicos_vigencia on public.avisos_publicos (fim) where encerrado_em is null;

-- Datas de registro não mudam; aviso encerrado não volta nem se edita (crie outro).
create or replace function public.avisos_publicos_antes_de_gravar()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.criado_em := now();
    new.encerrado_em := null;
  else
    if old.encerrado_em is not null then
      raise exception 'Aviso encerrado não se edita: publique um novo.';
    end if;
    new.criado_em := old.criado_em;
    if new.encerrado_em is not null then
      new.encerrado_em := now();
    end if;
  end if;
  new.titulo := btrim(new.titulo);
  new.texto := btrim(new.texto);
  new.link := nullif(btrim(new.link), '');
  new.atualizado_em := now();
  return new;
end $$;
revoke all on function public.avisos_publicos_antes_de_gravar() from public, anon, authenticated;

create trigger avisos_publicos_antes_de_gravar
  before insert or update on public.avisos_publicos
  for each row execute function public.avisos_publicos_antes_de_gravar();

create trigger zz_auditoria after insert or update on public.avisos_publicos
  for each row execute function public.registrar_auditoria();

alter table public.avisos_publicos enable row level security;
revoke all on public.avisos_publicos from public, anon, authenticated;
grant select on public.avisos_publicos to anon, authenticated;
grant insert (titulo, texto, nivel, inicio, fim, link) on public.avisos_publicos to authenticated;
grant update (titulo, texto, nivel, inicio, fim, link, encerrado_em) on public.avisos_publicos to authenticated;

create policy avisos_publicos_no_ar on public.avisos_publicos
  for select to anon, authenticated
  using (encerrado_em is null and inicio <= now() and fim > now());
create policy avisos_publicos_gestor_le on public.avisos_publicos
  for select to authenticated using (public.is_gestor());
create policy avisos_publicos_gestor_cria on public.avisos_publicos
  for insert to authenticated with check (public.is_gestor());
create policy avisos_publicos_gestor_edita on public.avisos_publicos
  for update to authenticated using (public.is_gestor()) with check (public.is_gestor());
