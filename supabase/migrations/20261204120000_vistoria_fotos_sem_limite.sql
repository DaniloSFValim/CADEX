-- Relatório fotográfico sem limite de fotos: o PDF pagina em folhas de 6 (paisagem)
-- e 4 (retrato). Remove o teto de 6 fotos da tabela.
-- Reversão: alter table public.vistorias_ia add constraint vistorias_ia_fotos_check check (cardinality(fotos) <= 6);
do $$
declare c text;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.vistorias_ia'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) ilike '%cardinality(fotos) <= 6%'
  loop
    execute format('alter table public.vistorias_ia drop constraint %I', c);
  end loop;
end $$;
