-- =====================================================================
-- CADEX — Verificação pública do relatório fotográfico (RVC).
--
-- O RVC é juntado ao processo no SEI e assinado lá; o CADEX não assina,
-- mas precisa provar que o arquivo é o que emitiu. Para isso:
--  * cada emissão guarda também o SHA-256 do próprio arquivo PDF
--    (`hash_arquivo`), gravado uma única vez, por quem emitiu, logo depois
--    de gerar o arquivo (o hash do conteúdo já ia impresso no rodapé);
--  * `verificar_rvc` deixa qualquer pessoa conferir um código: devolve só o
--    que o próprio relatório já imprime (número, data, tipo, emissor e cargo,
--    data da emissão) e os dois hashes — sem IP, navegador, matrícula,
--    local, fatos ou fotos.
--
-- Reversão: drop das duas funções e da coluna hash_arquivo.
-- =====================================================================

alter table public.vistoria_emissoes
  add column if not exists hash_arquivo text check (hash_arquivo is null or hash_arquivo ~ '^[0-9a-f]{64}$');

-- Grava o hash do arquivo: só o gestor que emitiu, só uma vez e só na primeira hora da emissão.
create or replace function public.registrar_arquivo_vistoria(_codigo text, _hash_arquivo text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_gestor() then raise exception 'Sem permissão para registrar o arquivo do relatório'; end if;
  update public.vistoria_emissoes
     set hash_arquivo = lower(_hash_arquivo)
   where codigo_verificacao = upper(btrim(_codigo))
     and emitido_por = auth.uid()
     and hash_arquivo is null
     and emitido_em > now() - interval '1 hour';
  if not found then raise exception 'Emissão não encontrada, de outra pessoa ou com arquivo já registrado'; end if;
end $$;
revoke all on function public.registrar_arquivo_vistoria(text, text) from public, anon;
grant execute on function public.registrar_arquivo_vistoria(text, text) to authenticated;

-- Conferência pública pelo código impresso no relatório.
create or replace function public.verificar_rvc(p_codigo text)
returns table (numero bigint, data_relatorio date, tipo text, emitido_em timestamptz,
               emissor_nome text, emissor_cargo text, hash text, hash_arquivo text)
language sql stable security definer set search_path = public as $$
  select v.numero, v.data_relatorio, v.tipo, e.emitido_em, e.emissor_nome, e.emissor_cargo, e.hash, e.hash_arquivo
    from public.vistoria_emissoes e
    join public.vistorias_ia v on v.id = e.vistoria_id
   where e.codigo_verificacao = upper(btrim(p_codigo));
$$;
comment on function public.verificar_rvc(text) is
  'Pública por desenho: confere um RVC pelo código. Devolve só o que o relatório já imprime e os hashes; sem IP, navegador, matrícula ou conteúdo da vistoria.';
revoke all on function public.verificar_rvc(text) from public;
grant execute on function public.verificar_rvc(text) to anon, authenticated;
