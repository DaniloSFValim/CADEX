-- =====================================================================
-- Impressão digital do esquema public (sem objetos de extensões), para
-- comparar o banco montado pelas migrações do repositório com a produção.
--
-- Uso:
--   1. Repositório: rode scripts/test-db.sh (o banco cadex_test fica no disco),
--      suba o Postgres local e rode este arquivo:
--        psql -h /tmp/cadex-pgsock -p 54329 -U postgres -d cadex_test -f scripts/impressao-esquema.sql
--   2. Produção: rode o mesmo SQL no editor do Supabase (ou pelo conector).
--   3. Compare as linhas. Tipo com impressão igual = sem diferença. Onde diferir,
--      rode a consulta de detalhe (abaixo, comentada) nos dois lados.
-- Corpos de função entram com espaços normalizados: só formatação não conta como
-- diferença; comentários SQL dentro do corpo contam. Não compara permissões
-- (GRANT), dados de catálogo nem sequências.
-- =====================================================================
with f as (
 select 'funcao' k, p.proname||'('||pg_get_function_identity_arguments(p.oid)||')' n,
   md5(regexp_replace(p.prosrc,'\s+',' ','g')||'|'||p.prosecdef::text||'|'||coalesce(array_to_string(p.proconfig,','),'')||'|'||p.provolatile::text||'|'||l.lanname||'|'||pg_get_function_result(p.oid)) h
 from pg_proc p join pg_language l on l.oid=p.prolang where p.pronamespace='public'::regnamespace and not exists (select 1 from pg_depend x where x.objid=p.oid and x.deptype='e')
 union all
 select 'coluna', c.relname||'.'||a.attname, md5(format_type(a.atttypid,a.atttypmod)||'|'||a.attnotnull::text||'|'||coalesce(pg_get_expr(d.adbin,d.adrelid),''))
 from pg_attribute a join pg_class c on c.oid=a.attrelid left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
 where c.relnamespace='public'::regnamespace and c.relkind in ('r','p') and not exists (select 1 from pg_depend x where x.objid=c.oid and x.deptype='e') and a.attnum>0 and not a.attisdropped
 union all
 select 'restricao', conrelid::regclass::text||'.'||conname, md5(pg_get_constraintdef(oid)) from pg_constraint where connamespace='public'::regnamespace and conrelid not in (select x.objid from pg_depend x where x.deptype='e')
 union all
 select 'politica', tablename||'.'||policyname, md5(cmd||'|'||array_to_string(roles,',')||'|'||coalesce(qual,'')||'|'||coalesce(with_check,'')) from pg_policies where schemaname='public'
 union all
 select 'gatilho', tgrelid::regclass::text||'.'||tgname, md5(regexp_replace(pg_get_triggerdef(oid), '^CREATE (CONSTRAINT )?TRIGGER \S+ ', '')) from pg_trigger where not tgisinternal and tgrelid in (select oid from pg_class where relnamespace='public'::regnamespace)
 union all
 select 'visao', relname, md5(pg_get_viewdef(oid)) from pg_class where relnamespace='public'::regnamespace and relkind in ('v','m') and not exists (select 1 from pg_depend x where x.objid=pg_class.oid and x.deptype='e')
 union all
 select 'indice', tablename||'.'||indexname, md5(indexdef) from pg_indexes where schemaname='public' and tablename not in (select c2.relname from pg_class c2 join pg_depend x on x.objid=c2.oid and x.deptype='e')
)
select k, count(*) as n, left(md5(string_agg(n||':'||h, ',' order by n)), 12) as impressao from f group by k order by k;

-- Detalhe: troque a última linha acima por esta para listar por tabela/função.
-- , g as (select k, case when k='funcao' then n else split_part(n,'.',1) end as chave, n, h from f where k<>'visao')
-- select k||'|'||chave||'|'||left(md5(string_agg(n||':'||h, ',' order by n)),6) from g group by k, chave order by 1;
