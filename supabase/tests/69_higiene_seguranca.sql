-- Higiene de segurança e convergência das vistorias (revisão de 2026-12-08).
begin;
do $$
declare v text; p text; papel text;
begin
  -- Visões públicas: só leitura, para anon e authenticated.
  foreach v in array array['public.comunicacoes_publicas', 'public.intervencoes_publicas'] loop
    foreach papel in array array['anon', 'authenticated'] loop
      if not has_table_privilege(papel, v, 'SELECT') then
        raise exception 'ASSERT: % não lê %', papel, v;
      end if;
      foreach p in array array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'TRIGGER', 'REFERENCES'] loop
        if has_table_privilege(papel, v, p) then
          raise exception 'ASSERT: % tem % em %', papel, p, v;
        end if;
      end loop;
    end loop;
  end loop;
  -- O validador de tipos continua executável por quem grava licenças (os gatilhos rodam com esses direitos).
  if not has_function_privilege('authenticated', 'public.tipos_intervencao_validar(text, text[], text[], text)', 'EXECUTE') then
    raise exception 'ASSERT: authenticated perdeu o validador de tipos (quebra o cadastro de licenças)';
  end if;

  -- Vistorias: um só gatilho de inserção e as políticas com os nomes do repositório.
  if (select count(*) from pg_trigger where tgrelid = 'public.vistorias_ia'::regclass and not tgisinternal
        and tgfoid = 'public.vistorias_ia_antes_de_inserir()'::regprocedure) <> 1
     or exists (select 1 from pg_trigger where tgrelid = 'public.vistorias_ia'::regclass and tgname = 'vistorias_ia_antes_de_inserir_trg') then
    raise exception 'ASSERT: gatilho de inserção das vistorias duplicado ou com nome antigo';
  end if;
  if (select count(*) from pg_policies where schemaname = 'public' and tablename = 'vistorias_ia'
        and policyname in ('vistorias_ia_gestor_le', 'vistorias_ia_gestor_cria', 'vistorias_ia_gestor_edita', 'vistorias_ia_gestor_exclui')) <> 4
     or exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'vistorias_ia'
                  and policyname in ('vistorias_ia_select_gestor', 'vistorias_ia_insert_gestor')) then
    raise exception 'ASSERT: políticas das vistorias fora do padrão';
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'vistorias_ia'
                   and policyname = 'vistorias_ia_gestor_cria' and with_check ilike '%criado_por = auth.uid()%') then
    raise exception 'ASSERT: inserção de vistoria sem a regra criado_por = auth.uid()';
  end if;
end $$;
rollback;
