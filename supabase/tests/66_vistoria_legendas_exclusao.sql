begin;
do $$
declare a uuid;
begin
  if not has_column_privilege('authenticated','public.vistorias_ia','legendas','UPDATE') then
    raise exception 'ASSERT: legendas não editáveis';
  end if;
  if not has_table_privilege('authenticated','public.vistorias_ia','DELETE') then
    raise exception 'ASSERT: fiscal não consegue excluir vistoria';
  end if;
  if not exists (select 1 from pg_policies where tablename='vistorias_ia' and policyname='vistorias_ia_gestor_exclui' and cmd='DELETE' and qual like '%is_gestor%') then
    raise exception 'ASSERT: exclusão sem restrição a gestor';
  end if;
  perform set_config('cadex.test_user_id','00000000-0000-4000-8000-0000000000aa',true);
  insert into public.vistorias_ia(tipo,local,descricao,fotos,legendas) values ('rotina','Rua A','Vala sem sinalização',array['avulsas/a.jpg','avulsas/b.jpg'],array['Vista geral','Detalhe']) returning id into a;
  update public.vistorias_ia set status='concluida', relatorio='{"resumo":"x"}' where id=a;
  update public.vistorias_ia set legendas=array['Vista geral da vala','Detalhe do tapume'] where id=a;
  if (select relatorio is null from public.vistorias_ia where id=a) then raise exception 'ASSERT: legenda apagou diagnóstico'; end if;
  begin
    update public.vistorias_ia set legendas=array['a','b','c'] where id=a;
    raise exception 'ASSERT: aceitou mais legendas que fotos';
  exception when raise_exception then
    if sqlerrm like 'ASSERT%' then raise; end if;
  end;
  begin
    update public.vistorias_ia set legendas=array[repeat('x',121)] where id=a;
    raise exception 'ASSERT: aceitou legenda longa';
  exception when raise_exception then
    if sqlerrm like 'ASSERT%' then raise; end if;
  end;
end $$;
rollback;
