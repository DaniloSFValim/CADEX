-- =====================================================================
-- CADEX — Conferência pública do arquivo dos documentos e das licenças.
--
-- O mesmo princípio do RVC (20261215120000): o CADEX não assina, mas prova
-- que um PDF é o que emitiu. Cada geração do PDF oficial grava o SHA-256 do
-- arquivo; a página pública do código (documento) ou do QR (licença) recebe
-- o hash calculado no navegador de quem conferiu e responde só se confere.
--
--  * Documentos oficiais (autos, termo, certidão): emitidos uma vez e
--    baixados quantas vezes for preciso. Cada download grava o hash do
--    arquivo gerado (`documento_arquivos`), por quem pode ler o documento
--    (gestor). Conferir não expõe nada além do que o PDF já imprime.
--  * Licença de obra: até aqui o PDF não deixava registro. Agora cada PDF
--    oficial é uma emissão (`licenca_emissoes`): quem emitiu (nome, cargo e
--    matrícula do cadastro), a Secretária informada, a hora (do servidor de
--    banco, a mesma impressa no PDF) e o hash do arquivo, gravado uma vez,
--    por quem emitiu, na primeira hora. Só gestor ou licenciador emite, e só
--    licença deferida, fora da lixeira e emitida no CADEX.
--
-- Reversão: drop das funções e das tabelas documento_arquivos e
-- licenca_emissoes (nada mais depende delas).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Documentos oficiais
-- ---------------------------------------------------------------------
create table if not exists public.documento_arquivos (
  id            bigint generated always as identity primary key,
  documento_id  uuid not null references public.documentos_oficiais(id),
  hash_arquivo  text not null check (hash_arquivo ~ '^[0-9a-f]{64}$'),
  gerado_em     timestamptz not null default now(),
  gerado_por    uuid not null references auth.users(id),
  unique (documento_id, hash_arquivo)
);
create index if not exists documento_arquivos_gerado_por_idx on public.documento_arquivos (gerado_por);

alter table public.documento_arquivos enable row level security;
revoke all on public.documento_arquivos from public, anon, authenticated;
grant select on public.documento_arquivos to authenticated;
create policy documento_arquivos_ler on public.documento_arquivos for select to authenticated
  using (public.is_gestor());

-- Grava o hash do arquivo baixado. Só quem lê os documentos (gestor). O mesmo arquivo não repete.
create or replace function public.registrar_arquivo_documento(_codigo text, _hash_arquivo text)
returns void language plpgsql security definer set search_path = public as $$
declare v_doc uuid;
begin
  if not public.is_gestor() then raise exception 'Sem permissão para registrar o arquivo do documento'; end if;
  select d.id into v_doc from public.documentos_oficiais d
   where upper(d.codigo_verificacao) = upper(regexp_replace(_codigo, '[^A-Za-z0-9]', '', 'g'));
  if v_doc is null then raise exception 'Documento não encontrado'; end if;
  insert into public.documento_arquivos (documento_id, hash_arquivo, gerado_por)
  values (v_doc, lower(btrim(_hash_arquivo)), auth.uid())
  on conflict (documento_id, hash_arquivo) do nothing;
end $$;
revoke all on function public.registrar_arquivo_documento(text, text) from public, anon;
grant execute on function public.registrar_arquivo_documento(text, text) to authenticated;

-- Conferência pública: o arquivo recebido (pelo hash) é um dos gerados para este código?
create or replace function public.conferir_arquivo_documento(p_codigo text, p_hash text)
returns table (confere boolean, arquivos_registrados int)
language sql stable security definer set search_path = public as $$
  select coalesce(bool_or(a.hash_arquivo = lower(btrim(p_hash))), false), count(a.id)::int
    from public.documentos_oficiais d
    left join public.documento_arquivos a on a.documento_id = d.id
   where upper(d.codigo_verificacao) = upper(regexp_replace(p_codigo, '[^A-Za-z0-9]', '', 'g'))
   group by d.id;
$$;
comment on function public.conferir_arquivo_documento(text, text) is
  'Pública por desenho: diz só se o hash do arquivo recebido é de um PDF gerado para o código e quantos foram gerados.';
revoke all on function public.conferir_arquivo_documento(text, text) from public;
grant execute on function public.conferir_arquivo_documento(text, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- Licenças de obra
-- ---------------------------------------------------------------------
create table if not exists public.licenca_emissoes (
  id               uuid primary key default gen_random_uuid(),
  licenca_id       uuid not null references public.licencas(id) on delete cascade,
  emitida_em       timestamptz not null default now(),
  emitido_por      uuid not null references auth.users(id),
  fiscal_nome      text not null,
  fiscal_cargo     text not null,
  fiscal_matricula text not null,
  secretaria_nome  text not null check (length(btrim(secretaria_nome)) between 3 and 200),
  hash_arquivo     text check (hash_arquivo is null or hash_arquivo ~ '^[0-9a-f]{64}$')
);
create index if not exists licenca_emissoes_licenca_idx on public.licenca_emissoes (licenca_id, emitida_em desc);
create index if not exists licenca_emissoes_emitido_por_idx on public.licenca_emissoes (emitido_por);

alter table public.licenca_emissoes enable row level security;
revoke all on public.licenca_emissoes from public, anon, authenticated;
grant select on public.licenca_emissoes to authenticated;
create policy licenca_emissoes_ler on public.licenca_emissoes for select to authenticated
  using (public.is_servidor());

-- Registra a emissão do PDF oficial antes de desenhá-lo: a hora impressa é a gravada aqui.
create or replace function public.registrar_emissao_licenca(_licenca_id uuid, _secretaria_nome text)
returns table (id uuid, emitida_em timestamptz)
language plpgsql security definer set search_path = public as $$
declare v_l public.licencas; v_s public.servidores;
begin
  if not (public.is_gestor() or public.is_licenciador()) then
    raise exception 'Sem permissão para emitir a licença';
  end if;
  select * into v_l from public.licencas l where l.id = _licenca_id;
  if v_l.id is null or v_l.excluida_em is not null then raise exception 'Licença não encontrada'; end if;
  if v_l.situacao <> 'deferida' then raise exception 'Só a licença deferida tem versão oficial'; end if;
  if v_l.emitida_em_sistema_anterior then raise exception 'Licença emitida no sistema anterior: o CADEX não emite o documento dela'; end if;
  if nullif(btrim(v_l.numero), '') is null then raise exception 'Informe o número da licença'; end if;
  select * into v_s from public.servidores s where s.user_id = auth.uid();
  if nullif(btrim(v_s.cargo), '') is null or nullif(btrim(v_s.matricula), '') is null then
    raise exception 'Complete sua matrícula e seu cargo no cadastro';
  end if;
  return query
    insert into public.licenca_emissoes as e (licenca_id, emitido_por, fiscal_nome, fiscal_cargo, fiscal_matricula, secretaria_nome)
    values (v_l.id, auth.uid(), v_s.nome, btrim(v_s.cargo), btrim(v_s.matricula), btrim(_secretaria_nome))
    returning e.id, e.emitida_em;
end $$;
revoke all on function public.registrar_emissao_licenca(uuid, text) from public, anon;
grant execute on function public.registrar_emissao_licenca(uuid, text) to authenticated;

-- Grava o hash do PDF gerado: só quem emitiu, uma vez, na primeira hora.
create or replace function public.registrar_arquivo_licenca(_emissao_id uuid, _hash_arquivo text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_gestor() or public.is_licenciador()) then
    raise exception 'Sem permissão para registrar o arquivo da licença';
  end if;
  update public.licenca_emissoes
     set hash_arquivo = lower(btrim(_hash_arquivo))
   where id = _emissao_id
     and emitido_por = auth.uid()
     and hash_arquivo is null
     and emitida_em > now() - interval '1 hour';
  if not found then raise exception 'Emissão não encontrada, de outra pessoa ou com arquivo já registrado'; end if;
end $$;
revoke all on function public.registrar_arquivo_licenca(uuid, text) from public, anon;
grant execute on function public.registrar_arquivo_licenca(uuid, text) to authenticated;

-- Conferência pública pelo código do QR: o arquivo é um PDF oficial desta licença?
-- Devolve só o que o PDF já imprime (hora da emissão, fiscal e cargo); sem matrícula.
create or replace function public.conferir_arquivo_licenca(p_codigo text, p_hash text)
returns table (confere boolean, arquivos_registrados int, emitida_em timestamptz, fiscal_nome text, fiscal_cargo text)
language sql stable security definer set search_path = public as $$
  with l as (
    select l.id from public.licencas l
     where l.codigo_publico = lower(btrim(p_codigo))
       and l.situacao in ('deferida', 'cancelada') and l.excluida_em is null
  ), achada as (
    select e.emitida_em, e.fiscal_nome, e.fiscal_cargo from public.licenca_emissoes e
     where e.licenca_id = (select id from l) and e.hash_arquivo = lower(btrim(p_hash))
     limit 1
  )
  select exists (select 1 from achada),
         (select count(*)::int from public.licenca_emissoes e where e.licenca_id = (select id from l) and e.hash_arquivo is not null),
         (select a.emitida_em from achada a), (select a.fiscal_nome from achada a), (select a.fiscal_cargo from achada a)
   where exists (select 1 from l);
$$;
comment on function public.conferir_arquivo_licenca(text, text) is
  'Pública por desenho: diz se o hash do arquivo recebido é de um PDF oficial da licença; devolve só hora, fiscal e cargo já impressos no PDF.';
revoke all on function public.conferir_arquivo_licenca(text, text) from public;
grant execute on function public.conferir_arquivo_licenca(text, text) to anon, authenticated;
