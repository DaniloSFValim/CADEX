-- Ordem de serviço interna obrigatória em todo serviço novo (decisão do gestor, 22/12/2026).
--
-- O art. 25 da Resolução Conjunta nº 001/2026 manda a equipe ter em campo a ordem de serviço;
-- com o número dela no registro, o fiscal confere o que a equipe na rua leva com o que a empresa
-- declarou no CADEX. Desde 20261228120000 o campo existia, opcional; agora o registro novo, programado
-- ou emergência, avulso, em lote ou na programação semanal, não grava sem ele.
--
-- Só o registro novo: o que já está gravado sem ordem de serviço continua válido (um serviço em
-- produção em 22/12/2026), e a nova data de um adiamento (remarcada_de) copia o que o serviço
-- original tinha, mesmo vazio, porque confirmar_execucao não pede de novo a ordem de serviço.
--
-- Um gatilho próprio, depois de comunicacoes_servico_antes_de_gravar (a ordem alfabética dos
-- gatilhos), que já tirou os espaços e trocou o texto vazio por nulo.
--
-- Reversão: drop trigger comunicacoes_servico_exige_ordem_servico on public.comunicacoes_servico;
-- drop function public.csp_exige_ordem_servico().

create or replace function public.csp_exige_ordem_servico()
returns trigger language plpgsql
set search_path = public as $$
begin
  if new.ordem_servico is null and new.remarcada_de is null then
    raise exception 'Informe o número da ordem de serviço interna, a que a equipe leva em campo (art. 25).';
  end if;
  return new;
end $$;

create trigger comunicacoes_servico_exige_ordem_servico
  before insert on public.comunicacoes_servico
  for each row execute function public.csp_exige_ordem_servico();

comment on column public.comunicacoes_servico.ordem_servico is
  'Número da ordem de serviço interna da empresa (art. 25), a que a equipe leva em campo. Obrigatório no registro novo desde 20261229120000 (a nova data de um adiamento copia o original); fora da consulta pública.';
