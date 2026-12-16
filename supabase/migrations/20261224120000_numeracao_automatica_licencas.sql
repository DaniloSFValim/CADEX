-- =====================================================================
-- Numeração automática das licenças a partir de 01/01/2027 (Brasília).
--
-- Decisão do gestor (16/12/2026): de 2027 em diante o número da licença
-- é gerado pelo CADEX, no padrão 000/AAAA, com sequência própria de cada
-- ano. O número sai quando a licença é gravada deferida sem número (na
-- criação ou na deferição) e o ano é o do dia, em Brasília.
--
-- - Número com ano de 2027 em diante nunca é digitado: o banco recusa.
-- - O número gerado não muda depois.
-- - Número de 2026 ou anterior continua aceito, digitado, porque licenças
--   emitidas antes do CADEX ainda precisam ser registradas.
-- - A sequência nunca reaproveita número: começa depois do maior número já
--   gravado no ano (inclusive na lixeira) e só cresce.
-- =====================================================================

create table if not exists public.licencas_numeracao (
  ano    int primary key check (ano >= 2027),
  ultimo int not null check (ultimo > 0)
);
comment on table public.licencas_numeracao is
  'Último número de licença gerado pelo CADEX em cada ano (de 2027 em diante). Só o gatilho licencas_a_numerar escreve.';
alter table public.licencas_numeracao enable row level security;
revoke all on public.licencas_numeracao from public, anon, authenticated;

-- Ano da numeração automática no instante dado (Brasília), ou null antes de 2027.
-- Separada para ficar clara e para os testes simularem 2027.
create or replace function public.licenca_ano_numeracao(p_instante timestamptz)
returns int
language sql
stable
set search_path = ''
as $$
  select case when p_instante >= timestamptz '2027-01-01 00:00:00-03'
              then extract(year from (p_instante at time zone 'America/Sao_Paulo'))::int end;
$$;
revoke execute on function public.licenca_ano_numeracao(timestamptz) from public, anon, authenticated;

-- Ano de um número no padrão 000/AAAA; null fora do padrão.
create or replace function public.licenca_ano_do_numero(p_numero text)
returns int
language sql
immutable
set search_path = ''
as $$
  select case when p_numero ~ '^[0-9]{3,}/[0-9]{4}$' then split_part(p_numero, '/', 2)::int end;
$$;
revoke execute on function public.licenca_ano_do_numero(text) from public, anon, authenticated;

-- Roda antes de licencas_antes_de_gravar (ordem alfabética dos gatilhos BEFORE),
-- que exige o número da licença deferida. Definer só para escrever a sequência.
create or replace function public.licencas_a_numerar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ano   int;
  v_ultimo int;
begin
  new.numero := nullif(btrim(new.numero), '');

  if tg_op = 'UPDATE' and coalesce(public.licenca_ano_do_numero(old.numero), 0) >= 2027
     and new.numero is distinct from old.numero then
    raise exception 'O número gerado pelo CADEX não muda (licença %).', old.numero;
  end if;
  if new.numero is not null and coalesce(public.licenca_ano_do_numero(new.numero), 0) >= 2027
     and (tg_op = 'INSERT' or new.numero is distinct from old.numero) then
    raise exception 'De 2027 em diante o número da licença é gerado pelo CADEX: deixe o campo em branco.';
  end if;

  v_ano := public.licenca_ano_numeracao(now());
  if new.numero is null and new.situacao = 'deferida' and v_ano is not null then
    insert into public.licencas_numeracao as n (ano, ultimo)
    values (v_ano, coalesce((
      select max(split_part(l.numero, '/', 1)::int) from public.licencas l
       where public.licenca_ano_do_numero(l.numero) = v_ano), 0) + 1)
    on conflict (ano) do update set ultimo = n.ultimo + 1
    returning ultimo into v_ultimo;
    new.numero := lpad(v_ultimo::text, 3, '0') || '/' || v_ano;
  end if;
  return new;
end;
$$;
revoke execute on function public.licencas_a_numerar() from public, anon, authenticated;

drop trigger if exists licencas_a_numerar on public.licencas;
create trigger licencas_a_numerar
  before insert or update on public.licencas
  for each row execute function public.licencas_a_numerar();
