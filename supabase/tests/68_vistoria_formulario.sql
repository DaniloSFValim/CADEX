-- Formulário de vistoria: data do relatório, tipos e número editável até 31/12/2026.
begin;
do $$
declare
  v uuid; w uuid; x uuid; t text; n bigint; nx bigint; nc bigint;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not has_column_privilege('authenticated','public.vistorias_ia','data_relatorio','UPDATE') then
    raise exception 'ASSERT: data do relatório não editável';
  end if;
  if not has_column_privilege('authenticated','public.vistorias_ia','numero','UPDATE') then
    raise exception 'ASSERT: número não editável no período de transição';
  end if;
  perform set_config('cadex.test_user_id','00000000-0000-4000-8000-0000000000aa',true);

  -- Tipos novos aceitos; tipo desconhecido recusado; data padrão é hoje em Brasília.
  foreach t in array array['drenagem','implantacao_antenas','previa_licenciamento','pos_licenciamento','operacao_fiscalizacao'] loop
    insert into public.vistorias_ia(tipo,local,descricao,fotos) values (t,'Rua A','Boca de lobo entupida',array['avulsas/a.jpg']) returning id into v;
  end loop;
  if (select data_relatorio from public.vistorias_ia where id=v) <> hoje then
    raise exception 'ASSERT: data padrão do relatório não é hoje';
  end if;
  begin
    insert into public.vistorias_ia(tipo,local,descricao,fotos) values ('qualquer','Rua A','Tipo que não existe',array['avulsas/a.jpg']);
    raise exception 'ASSERT: tipo desconhecido aceito';
  exception when check_violation then null;
  end;

  -- Data: editável antes da emissão, nunca futura, fixa depois da emissão.
  update public.vistorias_ia set data_relatorio = hoje - 3 where id=v;
  if (select data_relatorio from public.vistorias_ia where id=v) <> hoje - 3 then
    raise exception 'ASSERT: data do relatório não foi alterada';
  end if;
  begin
    update public.vistorias_ia set data_relatorio = hoje + 1 where id=v;
    raise exception 'ASSERT: data futura aceita';
  exception when raise_exception then if sqlerrm like 'ASSERT:%' then raise; end if;
  end;
  insert into public.vistoria_emissoes(vistoria_id, hash, codigo_verificacao, emitido_por, emissor_nome)
    values (v, repeat('a', 64), 'TEST-0001', '00000000-0000-4000-8000-0000000000aa', 'Fiscal');
  begin
    update public.vistorias_ia set data_relatorio = hoje - 5 where id=v;
    raise exception 'ASSERT: data mudou depois da emissão';
  exception when raise_exception then if sqlerrm like 'ASSERT:%' then raise; end if;
  end;
  update public.vistorias_ia set descricao = 'Boca de lobo desobstruída' where id=v;  -- o resto segue editável

  -- Número: relatório feito até 31/12/2026 aceita número escolhido.
  update public.vistorias_ia set criado_em = timestamptz '2026-11-20 10:00:00-03' where id=v;
  update public.vistorias_ia set numero = 4242 where id=v;
  if (select numero from public.vistorias_ia where id=v) <> 4242 then
    raise exception 'ASSERT: número escolhido não gravado';
  end if;
  begin
    update public.vistorias_ia set numero = 0 where id=v;
    raise exception 'ASSERT: número zero aceito';
  exception when raise_exception then if sqlerrm like 'ASSERT:%' then raise; end if;
  end;
  insert into public.vistorias_ia(tipo,local,descricao,fotos) values ('drenagem','Rua B','Sarjeta obstruída',array['avulsas/b.jpg']) returning id into w;
  update public.vistorias_ia set criado_em = timestamptz '2026-12-31 23:59:00-03' where id=w;
  begin
    update public.vistorias_ia set numero = 4242 where id=w;
    raise exception 'ASSERT: número repetido aceito';
  exception when unique_violation then null;
  end;
  -- Feito em 2027 (horário de Brasília): o número fica fixo.
  update public.vistorias_ia set criado_em = timestamptz '2027-01-01 00:00:00-03' where id=w;
  begin
    update public.vistorias_ia set numero = 5151 where id=w;
    raise exception 'ASSERT: número de relatório de 2027 alterado';
  exception when raise_exception then if sqlerrm like 'ASSERT:%' then raise; end if;
  end;

  -- A numeração automática pula o número já usado à mão.
  n := nextval('public.vistorias_ia_numero_seq');
  update public.vistorias_ia set numero = n + 1 where id=v;
  insert into public.vistorias_ia(tipo,local,descricao,fotos) values ('drenagem','Rua C','Galeria com entulho',array['avulsas/c.jpg']) returning id, numero into x, nx;
  if nx <> n + 2 then raise exception 'ASSERT: sequência não pulou o número usado (%, %)', n + 1, nx; end if;

  -- Na criação, o número escolhido vale só no período de transição.
  insert into public.vistorias_ia(tipo,local,descricao,fotos,numero) values ('drenagem','Rua D','Bueiro sem grelha',array['avulsas/d.jpg'],987654) returning numero into nc;
  if public.vistoria_numero_editavel(now()) and nc <> 987654 then
    raise exception 'ASSERT: número escolhido na criação ignorado no período de transição';
  elsif not public.vistoria_numero_editavel(now()) and nc = 987654 then
    raise exception 'ASSERT: número escolhido na criação aceito depois de 2026';
  end if;
end $$;
rollback;
