import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AbasPainel } from '../components/AbasPainel';
import { Badge, Empty, ErrorNote, Spinner, linkTexto } from '../components/ui';
import { Indicadores } from '../components/Indicadores';
import { SituacaoBadge, dataBR } from '../components/Situacao';
import { useAuth } from '../lib/auth';
import { formatCnpj } from '../lib/cnpj';
import { supabase } from '../lib/supabase';
import { contarPedidosPorLicenca, diasAberto, listarPedidosAbertos, type PedidoCorrecao } from '../lib/suspensoes';
import { hojeISO, listarEmpresas, podeAtuar, situacaoEfetiva, type Empresa, type SituacaoEfetiva } from '../lib/empresas';
import {
  estadoLicenca, listarLicencas, nomeExecutora, pendenciasLicencas, type LicencaComTrechos, type PendenciaLicenca,
} from '../lib/licencas';
import { NIVEL_LABEL, NIVEL_TOM, triagemRisco } from '../lib/triagem';
import { diasVencida, listarConfirmacoesVencidas, type ServicoPainel } from '../lib/painelProgramacao';

interface AnalisePendente {
  id: string;
  razao_social: string;
  nome_fantasia: string | null;
  cnpj: string;
  tipo: string;
  data_requerimento: string;
  dias_pendentes: number;
  processo_numero: string | null;
}

interface SaneamentoVencimento {
  id: string;
  razao_social: string;
  nome_fantasia: string | null;
  cnpj: string;
  tipo: string;
  notificacao_data: string;
  dias_restantes: number;
  data_vencimento: string;
  processo_numero: string | null;
}

interface InscricaoVencimento {
  id: string;
  razao_social: string;
  nome_fantasia: string | null;
  cnpj: string;
  tipo: string;
  situacao_efetiva: SituacaoEfetiva;
  portaria_data: string;
  validade_ate: string;
  dias_restantes: number;
  processo_numero: string | null;
}

interface Sumario {
  analises_pendentes: number;
  saneamentos_vencendo: number;
  inscricoes_vencendo: number;
}

export default function Pendencias() {
  const { podeEditar } = useAuth();
  const [sumario, setSumario] = useState<Sumario | null>(null);
  const [analises, setAnalises] = useState<AnalisePendente[]>([]);
  const [saneamentos, setSaneamentos] = useState<SaneamentoVencimento[]>([]);
  const [inscricoes, setInscricoes] = useState<InscricaoVencimento[]>([]);
  const [licencas, setLicencas] = useState<LicencaComTrechos[]>([]);
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [loading, setLoading] = useState(true);
  const [pedidosAbertos, setPedidosAbertos] = useState<(PedidoCorrecao & { licencas: { numero: string | null; processo_sei: string } | null })[]>([]);
  const [contagemPedidos, setContagemPedidos] = useState<Record<string, number>>({});
  const [error, setError] = useState<unknown>(null);
  const [vencidas, setVencidas] = useState<ServicoPainel[]>([]);
  const [erroVencidas, setErroVencidas] = useState<unknown>(null);

  useEffect(() => {
    if (!podeEditar) return;
    listarConfirmacoesVencidas(hojeISO()).then(setVencidas).catch(setErroVencidas);
  }, [podeEditar]);

  useEffect(() => {
    if (!podeEditar) return;
    listarPedidosAbertos().then(setPedidosAbertos).catch(() => setPedidosAbertos([]));
    contarPedidosPorLicenca().then(setContagemPedidos).catch(() => setContagemPedidos({}));
  }, [podeEditar]);

  useEffect(() => {
    if (!podeEditar) return;

    (async () => {
      try {
        const [sumRes, anlRes, sanRes, insRes, lic, emp] = await Promise.all([
          supabase.rpc('dashboard_sumario'),
          supabase.rpc('dashboard_analises_pendentes'),
          supabase.rpc('dashboard_saneamentos_vencimento'),
          supabase.rpc('dashboard_inscricoes_vencimento'),
          listarLicencas(),
          listarEmpresas(),
        ]);

        if (sumRes.error) throw sumRes.error;
        if (anlRes.error) throw anlRes.error;
        if (sanRes.error) throw sanRes.error;
        if (insRes.error) throw insRes.error;

        setSumario(sumRes.data[0] || { analises_pendentes: 0, saneamentos_vencendo: 0, inscricoes_vencendo: 0 });
        setAnalises(anlRes.data || []);
        setSaneamentos(sanRes.data || []);
        setInscricoes(insRes.data || []);
        setLicencas(lic);
        setEmpresas(emp);
      } catch (err) {
        setError(err);
      } finally {
        setLoading(false);
      }
    })();
  }, [podeEditar]);

  const obras = useMemo(() => pendenciasLicencas(licencas, hojeISO()), [licencas]);
  const porId = useMemo(() => new Map(empresas.map((e) => [e.id, e])), [empresas]);
  const confirmacoes = useMemo(() => porEmpresa(vencidas, hojeISO()), [vencidas]);

  // Triagem por empresa: reúne todos os sinais numa fila de ação ordenada.
  const triagem = useMemo(() => triagemRisco(empresas, {
    inscricoesVencendo: inscricoes.map((i) => ({ id: i.id, dias_restantes: i.dias_restantes })),
    saneamentos: saneamentos.map((s) => ({ id: s.id, dias_restantes: s.dias_restantes })),
    prazoEncerrado: obras.prazoEncerrado.map(({ licenca: l, dias }) => ({ executora_id: l.executora_id, numero: l.numero, dias })),
    semAsBuilt: obras.semAsBuilt.map(({ licenca: l, dias }) => ({ executora_id: l.executora_id, numero: l.numero, dias })),
    obrasSemHabilitacao: licencas
      .filter((l) => !l.anterior_resolucao && estadoLicenca(l, hojeISO()) === 'em_execucao')
      .filter((l) => {
        const exec = l.executora_id ? porId.get(l.executora_id) : undefined;
        return !!exec && !podeAtuar(situacaoEfetiva(exec, hojeISO()));
      })
      .map((l) => ({ executora_id: l.executora_id, numero: l.numero })),
  }, hojeISO()), [empresas, inscricoes, saneamentos, obras, licencas, porId]);

  if (!podeEditar) {
    return <Empty>Acesso negado: apenas o gestor tem acesso ao dashboard.</Empty>;
  }

  if (loading) return <Spinner />;
  if (error) return <ErrorNote error={error} />;

  const pendencias =
    (sumario?.analises_pendentes || 0) + (sumario?.saneamentos_vencendo || 0) +
    (sumario?.inscricoes_vencendo || 0) + obras.prazoEncerrado.length + obras.semAsBuilt.length +
    obras.semRecomposicao.length + vencidas.length;

  return (
    <>
    <AbasPainel />
    <div className="flex flex-col gap-14">
      <header className="max-w-3xl">
        <p className="flex items-center gap-2.5 text-sm font-medium text-tinta-500">
                    Painel da SECONSER, {dataBR(hojeISO())}
        </p>
        <h1 className="mt-3 font-display text-3xl font-bold leading-[1.1] tracking-[-0.01em] text-tinta-900 sm:text-4xl">
          {pendencias === 0
            ? 'Nada pede atenção agora.'
            : `${pendencias} ${pendencias === 1 ? 'item pede' : 'itens pedem'} atenção.`}
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-tinta-500">
          {pendencias === 0
            ? 'Nenhum prazo de inscrição ou licença está no limite; as listas abaixo estão vazias.'
            : 'Cada empresa e obra que precisa de ação está nas listas abaixo, em ordem de urgência.'}
        </p>
        <nav className="mt-7 flex flex-wrap gap-x-6 gap-y-2 text-base" aria-label="Atalhos">
          <Link to="/empresas" className={linkTexto}>Ver empresas</Link>
          <Link to="/obras" className={linkTexto}>Ver obras</Link>
        </nav>
      </header>

      <Indicadores colunas={2} itens={[
        { rotulo: 'Análises atrasadas', valor: sumario?.analises_pendentes || 0, detalhe: 'requeridas há mais de 15 dias',
          tom: sumario?.analises_pendentes ? 'atencao' : undefined },
        { rotulo: 'Inscrições por vencer', valor: sumario?.inscricoes_vencendo || 0, detalhe: 'validade termina em até 30 dias',
          tom: sumario?.inscricoes_vencendo ? 'atencao' : undefined },
      ]} />

      {/* Pedidos de correção: o mais antigo primeiro, e quem já voltou mais de uma vez (reincidência). */}
      <section aria-labelledby="pedidos-correcao-titulo">
        <CabecalhoSecao
          id="pedidos-correcao-titulo"
          titulo="Pedidos de correção abertos"
          descricao="Pendências registradas por licença, sem mudar a situação. Os mais antigos aparecem primeiro; reincidência é a licença com mais de um pedido."
        />
        <div className="mb-4">
          <Indicadores colunas={2} itens={[
            { rotulo: 'Abertos', valor: pedidosAbertos.length, tom: pedidosAbertos.length ? 'atencao' : undefined,
              detalhe: pedidosAbertos[0] ? `o mais antigo há ${diasAberto(pedidosAbertos[0].pedido_em, hojeISO())} dias` : 'nenhum aberto' },
            { rotulo: 'Reincidentes', valor: Object.values(contagemPedidos).filter((n) => n > 1).length, detalhe: 'licenças com mais de um pedido' },
          ]} />
        </div>
        {pedidosAbertos.length === 0 ? (
          <Empty>Nenhum pedido de correção aberto.</Empty>
        ) : (
          <ul className="divide-y divide-tinta-200 rounded-sm border border-tinta-200 bg-white" /* taste-skill-ignore: linha de tabela ou lista de registros */>
            {pedidosAbertos.map((p) => (
              <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm">
                <span>
                  <Link to={`/obras/${p.licenca_id}`} className={linkTexto}>{p.licencas?.numero ?? p.licencas?.processo_sei ?? 'Licença'}</Link>
                  <span className="text-tinta-700"> · {p.motivo}</span>
                </span>
                <span className="tabular text-tinta-500">
                  {diasAberto(p.pedido_em, hojeISO())} dias abertos{(contagemPedidos[p.licenca_id] ?? 0) > 1 ? ` · ${contagemPedidos[p.licenca_id]} pedidos nesta licença` : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Programação semanal: a empresa não disse se executou, cancelou ou adiou o serviço programado. */}
      <section aria-labelledby="confirmacoes-titulo">
        <CabecalhoSecao
          id="confirmacoes-titulo"
          titulo="Confirmações de execução vencidas"
          descricao="Serviços programados sem confirmação da empresa 2 dias úteis depois do fim previsto. A mais antiga primeiro."
          acao={<Link to="/programacao" className={`${linkTexto} text-sm`}>Ver a programação</Link>}
        />
        {erroVencidas ? <ErrorNote error={erroVencidas} /> : confirmacoes.length === 0 ? (
          <Empty>Nenhuma confirmação de execução vencida.</Empty>
        ) : (
          <ul aria-label="Empresas com confirmações vencidas" className="divide-y divide-tinta-200 rounded-sm border border-tinta-200 bg-white" /* taste-skill-ignore: linha de tabela ou lista de registros */>
            {confirmacoes.map((c) => (
              <li key={c.empresaId} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm">
                <span>
                  <Link to={`/empresas/${c.empresaId}`} className={linkTexto}>{c.nome}</Link>
                  <span className="text-tinta-700"> · {c.total} {c.total === 1 ? 'serviço sem confirmação' : 'serviços sem confirmação'}</span>
                </span>
                <span className="tabular text-tinta-500">a mais antiga vencida há {c.dias} dia{c.dias === 1 ? '' : 's'}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Fila de ação: uma empresa por linha, com todos os seus motivos */}
      <section>
        <CabecalhoSecao
          titulo="Empresas que exigem ação"
          descricao="Cada executora com alguma pendência, da mais urgente para a menos. As listas por tipo, abaixo, trazem o detalhe."
        />
        {triagem.length === 0 ? (
          <Empty>Nenhuma empresa com pendência de prazo ou de licença agora.</Empty>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-tinta-200 bg-white" /* taste-skill-ignore: linha de tabela ou lista de registros */>
            <table className="w-full text-left text-sm">
              <thead className="border-b border-tinta-200 text-tinta-400" /* taste-skill-ignore: linha de tabela ou lista de registros */>
                <tr>
                  <th className="px-3 py-2.5 text-left font-medium">Empresa</th>
                  <th className="px-3 py-2.5 text-left font-medium">Prioridade</th>
                  <th className="px-3 py-2.5 text-left font-medium">O que exige ação</th>
                </tr>
              </thead>
              <tbody>
                {triagem.map((r) => (
                  <tr key={r.id} className="border-b border-tinta-100 align-top hover:bg-tinta-50" /* taste-skill-ignore: linha de tabela ou lista de registros */>
                    <td className="px-3 py-2.5">
                      <Link to={`/empresas/${r.id}`} className="font-medium hover:text-marca-700 hover:underline">
                        {r.nome}
                      </Link>
                      {r.nome !== r.razaoSocial && <div className="text-xs text-tinta-500">{r.razaoSocial}</div>}
                      <div className="tabular text-xs text-tinta-500">{formatCnpj(r.cnpj)}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge tom={NIVEL_TOM[r.nivel]}>{NIVEL_LABEL[r.nivel]}</Badge>
                    </td>
                    <td className="px-3 py-2.5">
                      <ul className="flex flex-col gap-1">
                        {r.motivos.map((m, idx) => (
                          <li key={idx} className={m.nivel === 'critico' ? 'text-tinta-900' : 'text-tinta-600'}>
                            {m.texto}
                          </li>
                        ))}
                      </ul>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Análises Pendentes */}
      <section>
        <CabecalhoSecao titulo="Análises atrasadas"
                        descricao="Inscrições requeridas há mais de 15 dias sem decisão." />
        {/* Análises requeridas há mais de 15 dias */}
        {analises.length === 0 ? (
          <Empty>Nenhuma análise pendente há mais de 15 dias.</Empty>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-tinta-200 bg-white" /* taste-skill-ignore: linha de tabela ou lista de registros */>
            <table className="w-full text-left text-sm">
              <thead className="border-b border-tinta-200 text-tinta-400" /* taste-skill-ignore: linha de tabela ou lista de registros */>
                <tr>
                  <th className="px-3 py-2.5 text-left font-medium">Empresa</th>
                  <th className="px-3 py-2.5 text-left font-medium">CNPJ</th>
                  <th className="px-3 py-2.5 text-left font-medium">Requerida em</th>
                  <th className="px-3 py-2.5 text-right font-medium">Dias em análise</th>
                </tr>
              </thead>
              <tbody>
                {analises.map((a) => (
                  <tr key={a.id} className="border-b border-tinta-100 hover:bg-tinta-50" /* taste-skill-ignore: linha de tabela ou lista de registros */>
                    <td className="px-3 py-2.5">
                      <div className="font-medium">{a.nome_fantasia || a.razao_social}</div>
                      <div className="text-xs text-tinta-500">{a.razao_social}</div>
                    </td>
                    <td className="px-3 py-2.5 tabular text-sm">{formatCnpj(a.cnpj)}</td>
                    <td className="px-3 py-2.5 text-sm">{dataBR(a.data_requerimento)}</td>
                    <td className="px-3 py-2.5 text-right">
                      <Badge tom={a.dias_pendentes > 30 ? 'ruim' : 'alerta'}>{a.dias_pendentes} dias</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Inscrições Vencendo */}
      <section>
        <CabecalhoSecao titulo="Inscrições por vencer"
                        descricao="Inscrições APTA cuja validade termina em até 30 dias." />
        {inscricoes.length === 0 ? (
          <Empty>Nenhuma inscrição vencendo nos próximos 30 dias.</Empty>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-tinta-200 bg-white" /* taste-skill-ignore: linha de tabela ou lista de registros */>
            <table className="w-full text-left text-sm">
              <thead className="border-b border-tinta-200 text-tinta-400" /* taste-skill-ignore: linha de tabela ou lista de registros */>
                <tr>
                  <th className="px-3 py-2.5 text-left font-medium">Empresa</th>
                  <th className="px-3 py-2.5 text-left font-medium">CNPJ</th>
                  <th className="px-3 py-2.5 text-left font-medium">Situação</th>
                  <th className="px-3 py-2.5 text-left font-medium">Vence em</th>
                  <th className="px-3 py-2.5 text-right font-medium">Dias restantes</th>
                </tr>
              </thead>
              <tbody>
                {inscricoes.map((i) => (
                  <tr key={i.id} className="border-b border-tinta-100 hover:bg-tinta-50" /* taste-skill-ignore: linha de tabela ou lista de registros */>
                    <td className="px-3 py-2.5">
                      <div className="font-medium">{i.nome_fantasia || i.razao_social}</div>
                      <div className="text-xs text-tinta-500">{i.razao_social}</div>
                    </td>
                    <td className="px-3 py-2.5 tabular text-sm">{formatCnpj(i.cnpj)}</td>
                    <td className="px-3 py-2.5">
                      <SituacaoBadge s={i.situacao_efetiva} />
                    </td>
                    <td className="px-3 py-2.5 text-sm font-semibold">{dataBR(i.validade_ate)}</td>
                    <td className="px-3 py-2.5 text-right">
                      <Badge tom={i.dias_restantes <= 7 ? 'ruim' : 'alerta'}>{i.dias_restantes} dias</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Licenças de obra */}
      <section className="border-t border-tinta-200 pt-10" /* taste-skill-ignore: linha de tabela ou lista de registros */>
        <CabecalhoSecao titulo="Licenças de obra"
                        descricao="Obras cujo acompanhamento está pendente (arts. 24 e 26)."
                        acao={<Link to="/obras" className={`${linkTexto} text-sm`}>Ver todas as licenças</Link>} />
        <Indicadores colunas={3} itens={[
          { rotulo: 'Prazos encerrados', valor: obras.prazoEncerrado.length,
            detalhe: 'fim da obra ou serviço vencido, sem conclusão registrada', tom: obras.prazoEncerrado.length ? 'baixa' : undefined },
          { rotulo: 'Recomposição pendente', valor: obras.semRecomposicao.length,
            detalhe: 'obra concluída sem o pavimento recomposto', tom: obras.semRecomposicao.length ? 'baixa' : undefined },
          { rotulo: 'Sem As Built', valor: obras.semAsBuilt.length,
            detalhe: 'obra concluída sem o projeto como construído (art. 26)', tom: obras.semAsBuilt.length ? 'atencao' : undefined },
        ]} />

        <TabelaPendencias
          titulo="Termina em até 30 dias"
          vazio="Nenhuma obra em execução com fim previsto nos próximos 30 dias."
          coluna="Fim previsto" data={(l) => l.fim_previsto} sufixo="para terminar" tom="alerta"
          itens={obras.terminamEmBreve} porId={porId} />
        <TabelaPendencias
          titulo="Fim da obra ou serviço vencido"
          vazio="Nenhuma licença com prazo encerrado sem conclusão."
          coluna="Prazo terminou em" data={(l) => l.fim_previsto} sufixo="de atraso" tom="ruim"
          itens={obras.prazoEncerrado} porId={porId} />
        <TabelaPendencias
          titulo="Pavimento sem recomposição"
          vazio="Nenhuma obra concluída aguardando recomposição."
          coluna="Concluída em" data={(l) => l.concluida_em} sufixo="sem recompor" tom="ruim"
          itens={obras.semRecomposicao} porId={porId} />
        <TabelaPendencias
          titulo="Obra concluída sem As Built"
          vazio="Nenhuma obra concluída aguardando As Built."
          coluna="Concluída em" data={(l) => l.concluida_em} sufixo="sem As Built" tom="alerta"
          itens={obras.semAsBuilt} porId={porId} />

        {obras.historicasEmAberto > 0 && (
          <p className="mt-4 text-sm text-tinta-500">
            Além dessas, {obras.historicasEmAberto} licença{obras.historicasEmAberto === 1 ? '' : 's'} anterior
            {obras.historicasEmAberto === 1 ? '' : 'es'} à Resolução sem conclusão ou As Built registrados. Não
            entram nas listas: são registro histórico e costumam vir sem esses dados.
          </p>
        )}
      </section>
    </div>
    </>
  );
}

/** Cabeçalho de seção no padrão do NETRANK: título, uma linha de descrição e ação opcional. */
function CabecalhoSecao({ id, titulo, descricao, acao }: { id?: string; titulo: string; descricao: string; acao?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <div>
        <h2 id={id} className="font-display text-xl font-bold tracking-[-0.01em] text-tinta-900">{titulo}</h2>
        <p className="mt-1 text-sm text-tinta-500">{descricao}</p>
      </div>
      {acao}
    </div>
  );
}

function TabelaPendencias({ titulo, vazio, coluna, data, sufixo, tom, itens, porId }: {
  titulo: string; vazio: string; coluna: string; data: (l: LicencaComTrechos) => string | null;
  sufixo: string; tom: 'ruim' | 'alerta'; itens: PendenciaLicenca[];
  porId: Map<string, Empresa>;
}) {
  return (
    <div className="mt-6">
      <h3 className="mb-3 text-base font-semibold text-tinta-900">{titulo}</h3>
      {itens.length === 0 ? (
        <Empty>{vazio}</Empty>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-tinta-200 bg-white" /* taste-skill-ignore: linha de tabela ou lista de registros */>
          <table className="w-full text-left text-sm">
            <thead className="border-b border-tinta-200 text-tinta-400" /* taste-skill-ignore: linha de tabela ou lista de registros */>
              <tr>
                <th className="px-3 py-2.5 text-left font-medium">Licença</th>
                <th className="px-3 py-2.5 text-left font-medium">Executora</th>
                <th className="px-3 py-2.5 text-left font-medium">Local</th>
                <th className="px-3 py-2.5 text-left font-medium">{coluna}</th>
                <th className="px-3 py-2.5 text-right font-medium">Dias</th>
              </tr>
            </thead>
            <tbody>
              {itens.map(({ licenca: l, dias }) => (
                <tr key={l.id} className="border-b border-tinta-100 hover:bg-tinta-50" /* taste-skill-ignore: linha de tabela ou lista de registros */>
                  <td className="px-3 py-2.5">
                    <Link to={`/obras/${l.id}`} className="font-medium hover:text-marca-700 hover:underline">{l.numero}</Link>
                    <div className="tabular text-xs text-tinta-500">{l.processo_sei}</div>
                  </td>
                  <td className="px-3 py-2.5">{nomeExecutora(l, porId)}</td>
                  <td className="px-3 py-2.5">
                    {l.licenca_trechos[0]?.logradouro ?? '—'}
                    {l.licenca_trechos[0]?.bairro && <span className="text-tinta-500">, {l.licenca_trechos[0].bairro}</span>}
                  </td>
                  <td className="tabular px-3 py-2.5">{dataBR(data(l))}</td>
                  <td className="px-3 py-2.5 text-right">
                    <Badge tom={tom}>{dias} dia{dias === 1 ? '' : 's'} {sufixo}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Confirmações vencidas por empresa, a de pendência mais antiga primeiro. */
function porEmpresa(vencidas: ServicoPainel[], hoje: string) {
  const grupos = new Map<string, { empresaId: string; nome: string; total: number; dias: number }>();
  for (const c of vencidas) {
    const dias = diasVencida(c, hoje);
    const g = grupos.get(c.empresa_id) ?? { empresaId: c.empresa_id, nome: c.empresas?.razao_social ?? 'Empresa', total: 0, dias: 0 };
    g.total += 1; g.dias = Math.max(g.dias, dias);
    grupos.set(c.empresa_id, g);
  }
  return [...grupos.values()].sort((a, b) => b.dias - a.dias || a.nome.localeCompare(b.nome));
}
