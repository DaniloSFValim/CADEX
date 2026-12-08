-- =====================================================================
-- CADEX — Formulário de vistoria (RVC): data do relatório, novos tipos e
-- número editável no período de transição.
--
-- 1. data_relatorio: data impressa no RVC (o dia da semana é calculado dela).
--    O fiscal pode alterá-la até a primeira emissão do PDF (registro em
--    vistoria_emissoes); depois fica fixa. Nunca pode ser futura.
-- 2. tipo: novos tipos de vistoria (drenagem, implantação de antenas, prévia e
--    pós-licenciamento de obras e serviços). Os tipos antigos continuam válidos
--    para os relatórios já registrados.
-- 3. numero: editável (na criação e na edição) só em relatórios feitos até
--    31/12/2026, horário de Brasília. Fora disso, o banco numera sozinho; a
--    sequência pula números já usados à mão. A unicidade continua garantida.
--
-- Reversão: revoke update (data_relatorio, numero); drop trigger
-- vistoria_data_relatorio e sua função; restaurar vistoria_numero_fixo da
-- migração 20261204000000_vistoria_rvc.sql; drop column data_relatorio;
-- recriar o check de tipo só com os valores antigos.
-- =====================================================================

-- 1. Data do relatório ------------------------------------------------------
alter table public.vistorias_ia add column data_relatorio date;
update public.vistorias_ia set data_relatorio = (criado_em at time zone 'America/Sao_Paulo')::date;
alter table public.vistorias_ia
  alter column data_relatorio set default ((now() at time zone 'America/Sao_Paulo')::date),
  alter column data_relatorio set not null;

-- security definer: a trava consulta vistoria_emissoes sem depender da RLS de quem edita.
create function public.vistoria_data_relatorio() returns trigger
language plpgsql security definer set search_path = public as $$
declare hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if new.data_relatorio is null then new.data_relatorio := hoje; end if;
  if tg_op = 'INSERT' or new.data_relatorio is distinct from old.data_relatorio then
    if new.data_relatorio > hoje then
      raise exception 'A data do relatório não pode ser futura.';
    end if;
    if new.data_relatorio < date '2020-01-01' then
      raise exception 'Data do relatório inválida.';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.data_relatorio is distinct from old.data_relatorio
     and exists (select 1 from public.vistoria_emissoes e where e.vistoria_id = old.id) then
    raise exception 'A data do relatório não pode mudar depois da emissão do PDF.';
  end if;
  return new;
end $$;
revoke all on function public.vistoria_data_relatorio() from public, anon, authenticated;
create trigger vistoria_data_relatorio before insert or update on public.vistorias_ia
  for each row execute function public.vistoria_data_relatorio();

-- 2. Tipos de vistoria ------------------------------------------------------
do $$
declare c text;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.vistorias_ia'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) ilike '%tipo%obra_licenciada%denuncia%'
  loop
    execute format('alter table public.vistorias_ia drop constraint %I', c);
  end loop;
end $$;
alter table public.vistorias_ia add constraint vistorias_ia_tipo_check check (tipo in (
  -- atuais
  'drenagem', 'implantacao_antenas', 'previa_licenciamento', 'pos_licenciamento',
  -- anteriores, mantidos para os relatórios já registrados
  'obra_licenciada', 'obra_sem_licenca', 'denuncia', 'rotina', 'pos_obra', 'outra'
));

-- 3. Número do relatório ----------------------------------------------------
-- Relatórios feitos até 31/12/2026 (horário de Brasília) aceitam número escolhido.
create or replace function public.vistoria_numero_editavel(_criado timestamptz) returns boolean
language sql immutable set search_path = public as $$
  select _criado < timestamptz '2027-01-01 00:00:00-03';
$$;
grant execute on function public.vistoria_numero_editavel(timestamptz) to authenticated;

create or replace function public.vistoria_numero_fixo() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.numero is not null and public.vistoria_numero_editavel(now()) then
      if new.numero < 1 then raise exception 'Número do relatório inválido.'; end if;
    else
      -- Numeração automática: pula números já usados à mão no período de transição.
      loop
        new.numero := nextval('public.vistorias_ia_numero_seq');
        exit when not exists (select 1 from public.vistorias_ia where numero = new.numero);
      end loop;
    end if;
  elsif new.numero is distinct from old.numero then
    if not public.vistoria_numero_editavel(old.criado_em) then
      raise exception 'O número só pode ser alterado em relatórios feitos até 31/12/2026.';
    end if;
    if new.numero is null or new.numero < 1 then raise exception 'Número do relatório inválido.'; end if;
  end if;
  return new;
end $$;
revoke all on function public.vistoria_numero_fixo() from public, anon, authenticated;

grant update (data_relatorio, numero) on public.vistorias_ia to authenticated;
