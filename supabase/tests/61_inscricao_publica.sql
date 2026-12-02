-- =====================================================================
-- inscricao_publica: o público lê o processo de inscrição só de empresa
-- habilitada (mesmo critério da consulta_publica), e nada mais da empresa.
-- =====================================================================
begin;

do $$
declare
  n int;
begin
  if not has_function_privilege('anon', 'public.inscricao_publica(text)', 'execute') then
    raise exception 'ASSERT FALHOU: anon sem acesso a inscricao_publica';
  end if;
  select pronargs into n from pg_proc where proname = 'inscricao_publica';
  if n <> 1 then
    raise exception 'ASSERT FALHOU: assinatura inesperada de inscricao_publica';
  end if;
  -- Código inexistente não retorna linha.
  select count(*) into n from public.inscricao_publica('__nao_existe__');
  if n <> 0 then
    raise exception 'ASSERT FALHOU: inscricao_publica retornou linha para código inexistente';
  end if;
end $$;

rollback;
