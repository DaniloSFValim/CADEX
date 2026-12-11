-- =====================================================================
-- CADEX — Emissão do RVC com cargo e matrícula de quem gerou o relatório.
--
-- A última folha do relatório fotográfico passa a trazer a assinatura do
-- servidor que gerou o PDF (nome, cargo e matrícula). Esses dados são lidos
-- do cadastro (servidores) no momento da emissão e gravados junto dela, para
-- que um PDF emitido continue mostrando o cargo que a pessoa tinha naquele dia.
--
-- A função muda o tipo de retorno, então é recriada (drop + create) com as
-- mesmas regras: só gestor emite, security definer, search_path fixo, sem
-- acesso de anon.
-- Reversão: recriar a função de 20261204190000_vistoria_emissoes.sql e
-- remover as duas colunas.
-- =====================================================================

alter table public.vistoria_emissoes
  add column if not exists emissor_cargo text,
  add column if not exists emissor_matricula text;

drop function if exists public.registrar_emissao_vistoria(uuid, text, text);
create function public.registrar_emissao_vistoria(_vistoria uuid, _hash text, _user_agent text default null)
returns table (emitido_em timestamptz, ip text, emissor_nome text, codigo_verificacao text,
               emissor_cargo text, emissor_matricula text)
language plpgsql security definer set search_path = public as $$
declare
  h json := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json;
  v_ip text := nullif(trim(split_part(coalesce(h ->> 'x-forwarded-for', h ->> 'cf-connecting-ip', h ->> 'x-real-ip', ''), ',', 1)), '');
  v_nome text;
  v_cargo text;
  v_matricula text;
  v_codigo text;
begin
  if not public.is_gestor() then raise exception 'Sem permissão para emitir relatório de vistoria'; end if;
  if not exists (select 1 from public.vistorias_ia where id = _vistoria) then raise exception 'Vistoria não encontrada'; end if;
  select s.nome, nullif(btrim(s.cargo), ''), nullif(btrim(s.matricula), '')
    into v_nome, v_cargo, v_matricula
    from public.servidores s where s.user_id = auth.uid();
  v_nome := coalesce(v_nome, auth.jwt() ->> 'email', 'Servidor');
  loop
    v_codigo := upper(substr(md5(gen_random_uuid()::text), 1, 4) || '-' || substr(md5(gen_random_uuid()::text), 1, 4));
    exit when not exists (select 1 from public.vistoria_emissoes e where e.codigo_verificacao = v_codigo);
  end loop;
  return query
    insert into public.vistoria_emissoes (vistoria_id, hash, codigo_verificacao, ip, user_agent, emitido_por, emissor_nome,
                                          emissor_cargo, emissor_matricula)
    values (_vistoria, lower(_hash), v_codigo, v_ip, left(_user_agent, 300), auth.uid(), v_nome, v_cargo, v_matricula)
    returning vistoria_emissoes.emitido_em, vistoria_emissoes.ip, vistoria_emissoes.emissor_nome,
              vistoria_emissoes.codigo_verificacao, vistoria_emissoes.emissor_cargo, vistoria_emissoes.emissor_matricula;
end $$;
revoke all on function public.registrar_emissao_vistoria(uuid, text, text) from public, anon;
grant execute on function public.registrar_emissao_vistoria(uuid, text, text) to authenticated;
