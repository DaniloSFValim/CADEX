-- Campos do Relatório de Vistoria de Campo (RVC) da SECONSER.
-- numero é sequencial e só o banco atribui; os demais são entradas do fiscal.
create sequence public.vistorias_ia_numero_seq;
alter table public.vistorias_ia
  add column numero bigint not null default nextval('public.vistorias_ia_numero_seq'),
  add column demanda text check (demanda is null or char_length(demanda) <= 200),
  add column demandante text check (demandante is null or char_length(demandante) <= 100),
  add column prazo_decorrido text check (prazo_decorrido is null or char_length(prazo_decorrido) <= 50),
  add column prazo_a_vencer text check (prazo_a_vencer is null or char_length(prazo_a_vencer) <= 50),
  add column resp_nome text check (resp_nome is null or char_length(resp_nome) <= 100),
  add column resp_cargo text check (resp_cargo is null or char_length(resp_cargo) <= 100),
  add column resp_matricula text check (resp_matricula is null or char_length(resp_matricula) <= 30);
-- O default só numera as vistorias existentes; daqui em diante o gatilho atribui.
alter table public.vistorias_ia alter column numero drop default;
alter sequence public.vistorias_ia_numero_seq owned by public.vistorias_ia.numero;
alter table public.vistorias_ia add constraint vistorias_ia_numero_unico unique (numero);

-- O navegador não escolhe o número: o INSERT sempre usa a sequência.
create function public.vistoria_numero_fixo() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then new.numero := nextval('public.vistorias_ia_numero_seq');
  else new.numero := old.numero; end if;
  return new;
end $$;
revoke all on function public.vistoria_numero_fixo() from public, anon, authenticated;
create trigger vistoria_numero_fixo before insert or update on public.vistorias_ia
  for each row execute function public.vistoria_numero_fixo();

-- Dados de identificação do relatório não invalidam o diagnóstico da IA.
grant update (demanda, demandante, prazo_decorrido, prazo_a_vencer, resp_nome, resp_cargo, resp_matricula)
  on public.vistorias_ia to authenticated;
grant usage on sequence public.vistorias_ia_numero_seq to authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant usage on sequence public.vistorias_ia_numero_seq to service_role;
  end if;
end $$;
