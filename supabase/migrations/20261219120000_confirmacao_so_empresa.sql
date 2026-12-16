-- Confirmação de execução só pela empresa (decisão do gestor, 16/12/2026):
-- "É a empresa quem confirma. Gestor não intervém."
--
-- Antes, confirmar_execucao aceitava o gestor para qualquer empresa e a
-- política csp_gravar deixava gestor e licenciador mudarem `execucao` por
-- UPDATE direto. Agora:
--   * confirmar_execucao só aceita quem responde pela empresa da comunicação
--     (empresa_do_usuario, que já exige vínculo ativo, aal2 e senha trocada);
--   * um gatilho barra qualquer outra pessoa conectada que tente tirar a
--     comunicação de "prevista", por qualquer caminho. Sem usuário na requisição
--     (manutenção pelo SQL editor ou chave de serviço) o gatilho não age.
-- Nada muda para quem lê, nem nas demais colunas que o servidor já podia gravar.

create or replace function public.confirmar_execucao(
  p_id uuid, p_execucao text, p_motivo text default null,
  p_novo_inicio date default null, p_novo_fim date default null)
returns uuid language plpgsql security definer
set search_path = public as $$
declare
  v_empresa uuid := public.empresa_do_usuario();
  c public.comunicacoes_servico%rowtype;
  v_nova uuid;
begin
  select * into c from public.comunicacoes_servico x where x.id = p_id for update;
  -- "is distinct from": servidor não tem empresa, e a comparação com nulo não pode deixar passar.
  if c.id is null or c.empresa_id is distinct from v_empresa then
    raise exception 'Comunicação não encontrada.';
  end if;
  if c.programacao_id is not null and not exists (
       select 1 from public.programacoes_semanais p where p.id = c.programacao_id and p.enviada_em is not null) then
    raise exception 'Envie a programação da semana antes de confirmar a execução.';
  end if;
  if p_execucao not in ('executada', 'cancelada', 'adiada') then
    raise exception 'Situação de execução inválida.';
  end if;
  if c.execucao <> 'prevista' then
    raise exception 'A execução deste serviço já foi confirmada e não pode ser alterada.';
  end if;

  if p_execucao = 'adiada' then
    if p_novo_inicio is null or p_novo_fim is null then
      raise exception 'Informe a nova data de início e de fim do serviço adiado.';
    end if;
    insert into public.comunicacoes_servico (
      empresa_id, tipo, tipo_servico, responsavel, placas, local_servico, descricao,
      inicio_previsto, fim_previsto, comunicado_em, registrado_por,
      inicio_lat, inicio_lng, fim_lat, fim_lng, remarcada_de)
    values (
      c.empresa_id, 'programado', c.tipo_servico, c.responsavel, c.placas, c.local_servico, c.descricao,
      p_novo_inicio, p_novo_fim, now(), auth.uid(),
      c.inicio_lat, c.inicio_lng, c.fim_lat, c.fim_lng, c.id)
    returning id into v_nova;
  end if;

  update public.comunicacoes_servico
     set execucao = p_execucao, execucao_motivo = p_motivo
   where id = c.id;
  return v_nova;
end $$;

revoke execute on function public.confirmar_execucao(uuid, text, text, date, date) from public, anon;
grant execute on function public.confirmar_execucao(uuid, text, text, date, date) to authenticated;

create or replace function public.csp_confirmacao_so_empresa()
returns trigger language plpgsql security definer
set search_path = public as $$
begin
  if old.execucao = 'prevista' and new.execucao <> 'prevista'
     and auth.uid() is not null
     and public.empresa_do_usuario() is distinct from new.empresa_id then
    raise exception 'Só a empresa confirma a execução do serviço.';
  end if;
  return new;
end $$;

revoke execute on function public.csp_confirmacao_so_empresa() from public, anon, authenticated;

create trigger comunicacoes_servico_confirmacao_so_empresa
  before update of execucao on public.comunicacoes_servico
  for each row execute function public.csp_confirmacao_so_empresa();
