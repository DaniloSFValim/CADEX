begin;
do $$
declare v uuid; antes jsonb;
begin
  if has_column_privilege('authenticated','public.vistorias_ia','relatorio','UPDATE')
    or has_column_privilege('authenticated','public.vistorias_ia','status','UPDATE')
    or has_column_privilege('authenticated','public.vistorias_ia','modelo','UPDATE') then
    raise exception 'ASSERT: cliente consegue alterar saída da IA';
  end if;
  if not has_column_privilege('authenticated','public.vistorias_ia','parecer_fiscal','UPDATE') then
    raise exception 'ASSERT: parecer não editável';
  end if;
  if has_function_privilege('anon','public.reiniciar_vistoria(uuid)','EXECUTE') then
    raise exception 'ASSERT: reanálise pública';
  end if;
  perform set_config('cadex.test_user_id','00000000-0000-4000-8000-0000000000aa',true);
  insert into public.vistorias_ia(tipo,local,descricao,fotos) values ('rotina','Rua da Conceição','Vala sem sinalização',array['avulsas/x.jpg']) returning id into v;
  update public.vistorias_ia set status='concluida',relatorio='{"resumo":"antigo"}',modelo='teste' where id=v;
  select relatorio into antes from public.vistorias_ia where id=v;
  update public.vistorias_ia set parecer_fiscal='Notificar responsável' where id=v;
  if (select relatorio is distinct from antes from public.vistorias_ia where id=v) then raise exception 'ASSERT: parecer apagou diagnóstico'; end if;
  update public.vistorias_ia set descricao='Novas evidências em campo' where id=v;
  if (select relatorio is not null or status <> 'falhou' from public.vistorias_ia where id=v) then raise exception 'ASSERT: diagnóstico desatualizado permanece válido'; end if;
  perform set_config('cadex.test_user_id','',true);
  begin
    perform public.reiniciar_vistoria(v);
    raise exception 'ASSERT: reanálise sem fiscal permitida';
  exception when raise_exception then
    if sqlerrm like 'ASSERT:%' then raise; end if;
  end;
end $$;
rollback;
