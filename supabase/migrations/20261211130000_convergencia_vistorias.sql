-- =====================================================================
-- CADEX — Convergência do esquema de vistorias entre repositório e produção.
--
-- A comparação de esquemas (scripts/impressao-esquema.sql, revisão de
-- 2026-12-08) achou em produção, aplicados fora do histórico:
--   * gatilho de inserção com outro nome (vistorias_ia_antes_de_inserir_trg);
--   * função de inserção que tolera fotos nulas, mas levanta errcode 22023
--     (o teste 63 espera raise_exception);
--   * políticas com outros nomes, e a de inserção sem `criado_por = auth.uid()`
--     (efeito igual: o gatilho já força criado_por, mas a regra fica explícita).
-- Esta migração deixa os dois lados idênticos: nomes e regras do repositório,
-- tolerância a fotos nulas de produção. É idempotente.
-- =====================================================================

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
  foreach f in array coalesce(new.fotos, '{}'::text[]) loop
    if f !~ ('^' || pasta || '/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$') then
      raise exception 'Foto fora da pasta da vistoria: %', f;
    end if;
  end loop;
  return new;
end $$;
revoke all on function public.vistorias_ia_antes_de_inserir() from public, anon, authenticated;

drop trigger if exists vistorias_ia_antes_de_inserir_trg on public.vistorias_ia;
drop trigger if exists vistorias_ia_antes_de_inserir on public.vistorias_ia;
create trigger vistorias_ia_antes_de_inserir
  before insert on public.vistorias_ia
  for each row execute function public.vistorias_ia_antes_de_inserir();

drop policy if exists vistorias_ia_select_gestor on public.vistorias_ia;
drop policy if exists vistorias_ia_insert_gestor on public.vistorias_ia;
drop policy if exists vistorias_ia_gestor_le on public.vistorias_ia;
drop policy if exists vistorias_ia_gestor_cria on public.vistorias_ia;
create policy vistorias_ia_gestor_le on public.vistorias_ia
  for select to authenticated using (public.is_gestor());
create policy vistorias_ia_gestor_cria on public.vistorias_ia
  for insert to authenticated with check (public.is_gestor() and criado_por = auth.uid());
