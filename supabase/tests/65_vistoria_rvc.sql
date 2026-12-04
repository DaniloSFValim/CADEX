begin;
do $$
declare a uuid; b uuid; na bigint; nb bigint;
begin
  if has_column_privilege('authenticated','public.vistorias_ia','numero','UPDATE') then
    raise exception 'ASSERT: cliente consegue alterar o número do relatório';
  end if;
  if not has_column_privilege('authenticated','public.vistorias_ia','resp_matricula','UPDATE') then
    raise exception 'ASSERT: matrícula não editável';
  end if;
  perform set_config('cadex.test_user_id','00000000-0000-4000-8000-0000000000aa',true);
  insert into public.vistorias_ia(tipo,local,descricao,fotos,numero) values ('rotina','Rua A','Vala sem sinalização',array['avulsas/a.jpg'],999999) returning id, numero into a, na;
  insert into public.vistorias_ia(tipo,local,descricao,fotos) values ('rotina','Rua B','Poste inclinado na via',array['avulsas/b.jpg']) returning id, numero into b, nb;
  if na = 999999 then raise exception 'ASSERT: número escolhido pelo cliente'; end if;
  if nb <> na + 1 then raise exception 'ASSERT: número não sequencial (% , %)', na, nb; end if;
  update public.vistorias_ia set status='concluida', relatorio='{"resumo":"x"}' where id=a;
  update public.vistorias_ia set demanda='Instalação de poste', resp_nome='Leandro', numero=1 where id=a;
  if (select numero <> na or relatorio is null from public.vistorias_ia where id=a) then
    raise exception 'ASSERT: número mudou ou identificação apagou diagnóstico';
  end if;
end $$;
rollback;
