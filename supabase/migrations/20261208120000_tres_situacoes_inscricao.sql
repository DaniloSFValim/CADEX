-- =====================================================================
-- Inscrição no CADEX com só três situações:
--   em_analise          requerimento recebido, em análise;
--   pendente_documentos falta documento obrigatório ou algum venceu;
--                       não pode receber licença;
--   apta                entregou todos os documentos obrigatórios.
-- Saem deferida, em_saneamento, inapta e a situação calculada "vencida".
-- Validade expirada leva a apta para pendente_documentos.
-- Dados: as deferidas (todas com documentos completos) passam a apta;
-- em_saneamento e inapta, se existirem, passam a pendente_documentos.
-- O histórico (empresa_situacao_historico) guarda os nomes antigos como registro.
-- =====================================================================

alter table public.empresas drop constraint if exists empresas_situacao_check;


create or replace function public.situacao_efetiva(p_situacao text, p_validade date)
returns text language sql stable set search_path = public as $$
  select case
    when p_situacao = 'apta' and p_validade < current_date then 'pendente_documentos'
    else p_situacao end;
$$;

-- Regras de transição: APTA exige todos os documentos obrigatórios entregues
-- e dentro da validade. A portaria passa a ser opcional (conta a validade).
create or replace function public.empresas_situacao()
returns trigger language plpgsql set search_path = public as $$
declare
  v_falta_doc boolean := false;
begin
  if new.portaria_numero is not null and btrim(new.portaria_numero) = '' then
    new.portaria_numero := null;
  end if;

  if new.portaria_data is not null
     and (tg_op = 'INSERT' or new.portaria_data is distinct from old.portaria_data) then
    new.validade_ate := (new.portaria_data + interval '12 months')::date;
  end if;

  if tg_op = 'UPDATE' and new.situacao = old.situacao then
    return new;
  end if;

  if new.situacao = 'apta' and tg_op = 'UPDATE' then
    v_falta_doc := exists (
      select 1 from public.tipos_documento t
       where t.obrigatorio
         and public.perfil_documental(new.tipo, new.setores) = any(t.perfis)
         and not exists (
           select 1 from public.documentos d
            where d.empresa_id = new.id and d.tipo = t.codigo and d.status = 'entregue'
              and (d.validade is null or d.validade >= public.hoje_niteroi())
              and d.enviado_em = (select max(d2.enviado_em) from public.documentos d2
                                   where d2.empresa_id = new.id and d2.tipo = t.codigo)));
    if v_falta_doc then
      raise exception 'Há documentos obrigatórios pendentes ou vencidos: a empresa fica PENDENTE DE DOCUMENTOS até entregar tudo.';
    end if;
    new.notificacao_data := null;
  end if;

  return new;
end;
$$;

create or replace function public.empresas_publicacao_apta()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.portaria_numero is not null and new.portaria_data is not null
     and new.situacao in ('em_analise', 'pendente_documentos')
     and (tg_op = 'INSERT'
          or new.portaria_numero is distinct from old.portaria_numero
          or new.portaria_data is distinct from old.portaria_data
          or new.situacao is distinct from old.situacao) then
    new.situacao := 'apta';
  end if;
  return new;
end $$;

create or replace function public.dashboard_inscricoes_vencimento()
returns table(id uuid, razao_social text, nome_fantasia text, cnpj text, tipo text, situacao_efetiva text, portaria_data date, validade_ate date, dias_restantes bigint, processo_numero text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_gestor() then
    raise exception 'Acesso negado';
  end if;
  return query
  select e.id, e.razao_social, e.nome_fantasia, e.cnpj, e.tipo,
         public.situacao_efetiva(e.situacao, e.validade_ate),
         e.portaria_data, e.validade_ate,
         (e.validade_ate - current_date)::bigint,
         e.processo_numero
    from public.empresas e
   where e.situacao = 'apta'
     and e.validade_ate is not null
     and e.validade_ate between current_date and current_date + 30
   order by e.validade_ate asc;
end;
$$;

-- O saneamento de 30 dias deixou de existir: a função fica sem resultados.
create or replace function public.dashboard_saneamentos_vencimento()
returns table(id uuid, razao_social text, nome_fantasia text, cnpj text, tipo text, notificacao_data date, dias_restantes bigint, data_vencimento date, processo_numero text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_gestor() then
    raise exception 'Acesso negado';
  end if;
  return;
end;
$$;

-- Dados: com as regras novas já valendo (histórico e auditoria registram a troca).
update public.empresas set situacao = 'apta' where situacao = 'deferida';
update public.empresas set situacao = 'pendente_documentos' where situacao in ('em_saneamento', 'inapta');

alter table public.empresas add constraint empresas_situacao_check
  check (situacao in ('em_analise', 'pendente_documentos', 'apta'));
