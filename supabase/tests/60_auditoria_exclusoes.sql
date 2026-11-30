-- =====================================================================
-- Exclusões em comunicacoes_servico e intervencoes_sem_licenca ficam na
-- auditoria: o gatilho zz_auditoria_exclusao precisa existir nas duas tabelas
-- e chamar registrar_auditoria() depois de cada DELETE.
-- =====================================================================
begin;

do $$
declare
  t text;
  n int;
begin
  foreach t in array array['comunicacoes_servico', 'intervencoes_sem_licenca'] loop
    select count(*) into n
      from pg_trigger g
      join pg_class c on c.oid = g.tgrelid
      join pg_namespace s on s.oid = c.relnamespace
      join pg_proc p on p.oid = g.tgfoid
     where s.nspname = 'public'
       and c.relname = t
       and g.tgname = 'zz_auditoria_exclusao'
       and p.proname = 'registrar_auditoria'
       and (g.tgtype & 1) = 1      -- por linha
       and (g.tgtype & 8) = 8;     -- DELETE
    if n <> 1 then
      raise exception 'ASSERT FALHOU: % sem gatilho de auditoria de exclusão', t;
    end if;
  end loop;
end $$;

rollback;
