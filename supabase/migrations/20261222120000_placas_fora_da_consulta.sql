-- Placas dos veículos fora da consulta pública (decisão do gestor, 16/12/2026).
--
-- A view comunicacoes_publicas, lida sem login pelo mapa e pela lista
-- "Serviços nas vias", entregava as placas de cada serviço, embora nenhuma
-- tela pública as mostrasse. Placa ligada a local e horário de trabalho é
-- dado pessoal que a consulta não precisa (LGPD, art. 6º, III: necessidade).
-- O CISP e os servidores continuam vendo as placas na área restrita, na
-- própria comunicacoes_servico.
--
-- create or replace não remove coluna: a view é recriada com as mesmas
-- linhas, janela e colunas, menos placas, e volta a ser só leitura.
-- Nada depende dela no banco; o site lê com select('*') e não usa placas.
--
-- Reversão: recriar a view como em 20261217120000_programacao_semanal.sql
-- (com c.placas depois de c.local_servico) e repetir permissões e comentário.

drop view public.comunicacoes_publicas;

create view public.comunicacoes_publicas with (security_barrier = true) as
select
  c.id,
  c.tipo,
  e.razao_social,
  e.codigo_cadex,
  c.tipo_servico,
  c.descricao,
  c.local_servico,
  c.inicio_lat, c.inicio_lng, c.fim_lat, c.fim_lng,
  c.ocorrido_em,
  c.inicio_previsto,
  c.fim_previsto,
  c.comunicado_em
from public.comunicacoes_servico c
join public.empresas e on e.id = c.empresa_id and not e.teste
     and public.situacao_efetiva(e.situacao, e.validade_ate) in ('deferida', 'apta')
where c.execucao not in ('cancelada', 'adiada')
  and (c.programacao_id is null or exists (
         select 1 from public.programacoes_semanais p
          where p.id = c.programacao_id and p.enviada_em is not null))
  and ((c.tipo = 'programado'
         and c.fim_previsto >= public.hoje_niteroi() - 7
         and c.inicio_previsto <= public.hoje_niteroi() + 15)
    or (c.tipo = 'emergencia'
         and c.fim_previsto >= public.hoje_niteroi() - 15
         and c.inicio_previsto <= public.hoje_niteroi()));

revoke all on public.comunicacoes_publicas from public, anon, authenticated;
grant select on public.comunicacoes_publicas to anon, authenticated;

comment on view public.comunicacoes_publicas is
  'Pública por desenho: roda com os direitos do dono (alerta security_definer_view aceito) para expor só comunicações programadas e de emergência dentro da janela, de empresas ativas e não-teste. Sem responsável, protocolo nem placas. Somente leitura.';
