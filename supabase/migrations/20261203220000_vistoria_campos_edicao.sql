-- Inputs editable by gestores; AI output remains server-only.
alter table public.vistorias_ia
  add column empresa_nome text check (empresa_nome is null or char_length(empresa_nome) <= 150),
  add column processo_sei text check (processo_sei is null or char_length(processo_sei) <= 50),
  add column gravidade text not null default 'rotina' check (gravidade in ('rotina','atencao','emergencia')),
  add column parecer_fiscal text check (parecer_fiscal is null or char_length(parecer_fiscal) <= 4000),
  add column latitude double precision check (latitude between -90 and 90),
  add column longitude double precision check (longitude between -180 and 180),
  add column precisao_gps double precision check (precisao_gps >= 0),
  add column atualizado_em timestamptz not null default now(),
  add constraint vistoria_gps_par check ((latitude is null) = (longitude is null));

grant update (tipo, local, descricao, fotos, empresa_nome, processo_sei, gravidade, parecer_fiscal, latitude, longitude, precisao_gps)
  on public.vistorias_ia to authenticated;
create policy vistorias_ia_gestor_edita on public.vistorias_ia for update to authenticated
  using (public.is_gestor()) with check (public.is_gestor());

create function public.vistoria_antes_editar() returns trigger language plpgsql set search_path = public as $$
declare f text;
begin
  new.atualizado_em := clock_timestamp();
  foreach f in array new.fotos loop
    if f !~ ('^' || coalesce(new.licenca_id::text, 'avulsas') || '/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$') then
      raise exception 'Foto fora da pasta da vistoria';
    end if;
  end loop;
  if row(new.tipo,new.local,new.descricao,new.fotos,new.empresa_nome,new.processo_sei,new.gravidade,new.latitude,new.longitude)
    is distinct from row(old.tipo,old.local,old.descricao,old.fotos,old.empresa_nome,old.processo_sei,old.gravidade,old.latitude,old.longitude) then
    new.relatorio := null; new.modelo := null; new.concluido_em := null;
    new.status := 'falhou'; new.erro := 'Dados alterados. Reexecute a análise.';
  end if;
  return new;
end $$;
revoke all on function public.vistoria_antes_editar() from public, anon, authenticated;
create trigger vistoria_antes_editar before update on public.vistorias_ia for each row execute function public.vistoria_antes_editar();

create function public.reiniciar_vistoria(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_gestor() then raise exception 'Acesso exclusivo da fiscalização'; end if;
  update public.vistorias_ia set status='processando', relatorio=null, erro=null, modelo=null, concluido_em=null where id=p_id;
  if not found then raise exception 'Vistoria não encontrada'; end if;
end $$;
revoke all on function public.reiniciar_vistoria(uuid) from public, anon;
grant execute on function public.reiniciar_vistoria(uuid) to authenticated;
