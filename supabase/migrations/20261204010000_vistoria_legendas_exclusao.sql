-- Legendas das fotos (mesma ordem de `fotos`) e exclusão de vistorias pela fiscalização.
-- A ordem das fotos é a ordem do PDF; legenda não invalida o diagnóstico da IA.
alter table public.vistorias_ia add column legendas text[] not null default '{}';

create function public.vistoria_legendas_validas() returns trigger language plpgsql set search_path = public as $$
declare l text;
begin
  if cardinality(new.legendas) > cardinality(new.fotos) then
    raise exception 'Há mais legendas do que fotos';
  end if;
  foreach l in array new.legendas loop
    if char_length(coalesce(l, '')) > 120 then raise exception 'Legenda passa de 120 caracteres'; end if;
  end loop;
  return new;
end $$;
revoke all on function public.vistoria_legendas_validas() from public, anon, authenticated;
create trigger vistoria_legendas_validas before insert or update on public.vistorias_ia
  for each row execute function public.vistoria_legendas_validas();

grant update (legendas) on public.vistorias_ia to authenticated;

-- Exclusão: só gestor (fiscalização). As fotos são apagadas do bucket pelo cliente (a política de storage já cobre gestores).
grant delete on public.vistorias_ia to authenticated;
create policy vistorias_ia_gestor_exclui on public.vistorias_ia for delete to authenticated
  using (public.is_gestor());
