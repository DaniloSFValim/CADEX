import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { Cabecalho } from '../components/Cabecalho';
import { Rodape } from '../components/Rodape';
import { ErrorNote, linkTexto } from '../components/ui';
import { PublicIcon } from '../components/PublicIcon';
import { Indicadores } from '../components/Indicadores';
import { SeloSituacao } from '../components/SeloSituacao';
import { AcoesFichaPublica } from '../components/empresa/AcoesFichaPublica';
import { dataBR } from '../components/Situacao';
import { caixaNome } from '../lib/caixaNome';
import { formatCnpj } from '../lib/cnpj';
import { SITUACAO_PUBLICA_LABEL, atuacaoPorExecutora, buscarObrasPublicas, chaveNome, contratacaoPorContratante, nomeNoMapa, type AtuacaoExecutora, type ObraPublica } from '../lib/obras';
import {
  SETOR_LABEL, SITUACOES_HABILITADAS, TIPO_LABEL, consultaPublica, listaComE, oQueAEmpresaFaz, urlLogo,
  type LinhaPublica,
} from '../lib/empresas';

/**
 * Ficha pública de uma empresa inscrita (LGPD: finalidade e necessidade). Mostra só dados da
 * pessoa jurídica e da inscrição, que já aparecem na consulta. Não há contato, pessoa física,
 * veículo, documento nem endereço de sede aqui.
 */
const MiniMapaEmpresa = lazy(() => import('../components/MiniMapaEmpresa'));

export default function ConsultaEmpresa() {
  const { codigo = '' } = useParams();
  const [linhas, setLinhas] = useState<LinhaPublica[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [responsaveis, setResponsaveis] = useState<{ nome: string; conselho: string; registro_numero: string; registro_uf: string | null }[]>([]);
  useEffect(() => {
    if (!codigo) return;
    // Só nome, conselho e registro. Se falhar, a ficha segue sem a seção.
    void supabase.rpc('responsaveis_tecnicos_publicos', { p_codigo_cadex: codigo })
      .then(({ data, error: erro }) => setResponsaveis(erro ? [] : (data as typeof responsaveis) ?? []));
  }, [codigo]);
  const [representante, setRepresentante] = useState<string | null>(null);
  useEffect(() => {
    if (!codigo) return;
    void supabase.rpc('representante_legal_publico', { p_codigo_cadex: codigo })
      .then(({ data, error: erro }) => setRepresentante(erro ? null : (typeof data === 'string' ? data : null)));
  }, [codigo]);
  // Processo e data do requerimento de inscrição. Se a função ainda não existir no banco, a ficha segue sem eles.
  const [inscricao, setInscricao] = useState<{ processo_numero: string | null; data_requerimento: string | null } | null>(null);
  useEffect(() => {
    if (!codigo) return;
    void supabase.rpc('inscricao_publica', { p_codigo_cadex: codigo })
      .then(({ data, error: erro }) => setInscricao(erro ? null : ((data as typeof inscricao[]) ?? [])[0] ?? null));
  }, [codigo]);
  const [atuacao, setAtuacao] = useState<Map<string, AtuacaoExecutora>>(new Map());
  const [contratacao, setContratacao] = useState<Map<string, AtuacaoExecutora>>(new Map());
  const [obras, setObras] = useState<ObraPublica[]>([]);

  useEffect(() => { consultaPublica().then(setLinhas).catch(setError); }, []);
  useEffect(() => {
    buscarObrasPublicas()
      .then((o) => { setObras(o); setAtuacao(atuacaoPorExecutora(o)); setContratacao(contratacaoPorContratante(o)); })
      .catch(() => { setAtuacao(new Map()); setContratacao(new Map()); });
  }, []);

  const l = useMemo(
    () => (linhas ?? []).find((x) => x.codigo_cadex.toLowerCase() === codigo.toLowerCase()) ?? null,
    [linhas, codigo],
  );
  const chave = l ? chaveNome(nomeNoMapa(l)) : '';
  const atua = atuacao.get(chave);
  const contrata = contratacao.get(chave);
  const impedida = l ? !SITUACOES_HABILITADAS.includes(l.situacao) : false;
  // Obras mais recentes em que a empresa executou ou contratou, as em andamento primeiro.
  const recentes = useMemo(() => {
    if (!chave) return [];
    const ordem = (o: ObraPublica) => (o.situacao === 'vigente' || o.situacao === 'aguardando_inicio' ? 0 : 1);
    return obras
      .filter((o) => (o.executora && chaveNome(o.executora) === chave) || (o.contratante && chaveNome(o.contratante) === chave))
      .sort((a, b) => ordem(a) - ordem(b) || (b.inicio_previsto ?? '').localeCompare(a.inicio_previsto ?? ''))
      .slice(0, 5);
  }, [obras, chave]);
  // Obras licenciadas e executadas pela empresa (como executora ou contratante) em solo municipal:
  // canceladas e ainda não iniciadas não entram, porque não foram executadas.
  const licenciadas = useMemo(() => (chave
    ? obras.filter((o) => o.situacao !== 'cancelada' && o.situacao !== 'aguardando_inicio' && ((o.executora && chaveNome(o.executora) === chave) || (o.contratante && chaveNome(o.contratante) === chave)))
    : []), [obras, chave]);
  // Só as que estão em execução na data de hoje; o histórico não conta como "em andamento".
  const emAndamento = useMemo(() => licenciadas.filter((o) => o.situacao === 'vigente').length, [licenciadas]);

  return (
    <div className="cadex-company-sheet flex min-h-svh flex-col bg-tinta-50">
      <Cabecalho />
      <main id="conteudo" tabIndex={-1} className="mx-auto w-full max-w-5xl flex-1 px-4 py-10">
        <Link to="/consulta" className="cadex-company-actions inline-flex items-center gap-1.5 rounded-md border border-tinta-200 bg-white px-3 py-1.5 text-sm font-semibold text-tinta-800 shadow-sm transition-colors hover:border-marca-500 hover:text-marca-700">← Empresas registradas</Link>
        <ErrorNote error={error} />
        {!linhas && !error && (
          <div aria-busy="true" aria-label="Carregando a ficha" className="mt-8 motion-safe:animate-pulse">
            <div className="rounded-superficie border border-tinta-200 bg-white p-6">
              <div className="h-4 w-2/5 rounded-sm bg-tinta-200" />
              <div className="mt-4 h-7 w-3/4 rounded-sm bg-tinta-200" />
              <div className="mt-3 h-4 w-1/3 rounded-sm bg-tinta-200" />
            </div>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <div className="h-20 rounded-superficie bg-tinta-200/60" />
              <div className="h-20 rounded-superficie bg-tinta-200/60" />
            </div>
            <div className="mt-6 h-32 rounded-superficie bg-tinta-200/60" />
          </div>
        )}

        {linhas && !l && (
          <div className="mt-8 cartao p-6">
            <p className="text-tinta-800">Não encontramos esta empresa na consulta pública.</p>
          </div>
        )}

        {l && (
          <>
            <div className="mt-4"><AcoesFichaPublica codigo={l.codigo_cadex} /></div>
            {/* Cabeçalho de situação: cadastro no CADEX e conformidade com a Resolução Conjunta 001/2026. */}
            <header className="mt-6 overflow-hidden rounded-lg border border-tinta-200 bg-white shadow-sm">
              <div className={`h-1.5 ${impedida ? 'bg-baixa' : 'bg-alta'}`} aria-hidden="true" />
              <div className="flex flex-wrap items-start gap-4 p-5 sm:p-6">
                {l.logo_arquivo ? (
                  <img src={urlLogo(l.logo_arquivo)} alt="" className="h-16 w-16 flex-none rounded-md border border-tinta-200 bg-white object-contain p-1" />
                ) : (
                  <span className="grid h-16 w-16 flex-none place-items-center rounded-md bg-marca-50 text-marca-700"><PublicIcon name="company" width={28} height={28} /></span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-tinta-500">Ficha pública</p>
                  <h1 className="mt-0.5 font-display text-2xl font-bold leading-tight text-tinta-900 sm:text-3xl">{caixaNome(l.razao_social)}</h1>
                  {l.nome_fantasia && <p className="mt-0.5 text-sm text-tinta-500">{caixaNome(l.nome_fantasia)}</p>}
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-tinta-700">
                    <SeloSituacao situacao={l.situacao} grande />
                    <span className="inline-flex items-center gap-1.5"><PublicIcon name="company" width={15} height={15} className="text-marca-700" />{TIPO_LABEL[l.tipo]}</span>
                    {l.validade_ate && (
                      <span className={`inline-flex items-center gap-1.5 tabular ${l.situacao === 'vencida' ? 'font-medium text-baixa' : ''}`}><PublicIcon name="calendar" width={15} height={15} />Válida até {dataBR(l.validade_ate)}</span>
                    )}
                  </div>
                </div>
              </div>
              <div role="status" className={`flex items-start gap-3 border-t px-5 py-4 sm:px-6 ${impedida ? 'border-baixa/20 bg-baixa/5' : 'border-alta/20 bg-alta/5'}`}>
                <PublicIcon name={impedida ? 'alert' : 'check'} className={`mt-0.5 flex-none ${impedida ? 'text-baixa' : 'text-alta'}`} />
                <div>
                  <p className="font-semibold text-tinta-900">{impedida ? 'Inscrição com impedimento no CADEX' : 'Cadastrada no CADEX'}</p>
                  <p className="mt-0.5 text-sm text-tinta-700">
                    {impedida
                      ? 'Não cumpre os requisitos da Resolução Conjunta 001/2026 SECONSER/SEOP.'
                      : `Em dia com a Resolução Conjunta 001/2026 SECONSER/SEOP${l.validade_ate ? `, válida até ${dataBR(l.validade_ate)}` : ''}.`}
                    {impedida && <> {oQueAEmpresaFaz(l)}</>}
                  </p>
                </div>
              </div>
            </header>

            <div className="mt-4">
              <Indicadores itens={[
                { icone: 'works', rotulo: 'Obras no município', valor: licenciadas.length },
                { icone: 'pin', rotulo: 'Em andamento hoje', valor: emAndamento, tom: 'alta' },
                { icone: 'layers', rotulo: 'Setores', valor: l.setores.length },
              ]} />
              <p className="mt-2 text-sm text-tinta-600">
                {licenciadas.length} {licenciadas.length === 1 ? 'obra licenciada e executada' : 'obras licenciadas e executadas'} em solo municipal.
              </p>
            </div>

            <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_1.1fr]">
            <section aria-label="Obras licenciadas no município" className="cadex-company-map overflow-hidden rounded-lg border border-tinta-200 bg-white shadow-sm lg:order-2">
              <div className="flex items-center gap-2 border-b border-tinta-100 px-5 py-3">
                <PublicIcon name="map" className="text-marca-700" />
                <h2 className="font-display text-base font-bold text-tinta-900">Obras licenciadas no município</h2>
                <span className="ml-auto text-xs text-tinta-500">{licenciadas.length} {licenciadas.length === 1 ? 'obra' : 'obras'}</span>
              </div>
              {licenciadas.length > 0 ? (
                <Suspense fallback={<div className="h-72 bg-tinta-100" />}><MiniMapaEmpresa obras={licenciadas} /></Suspense>
              ) : (
                <p className="px-5 py-10 text-center text-sm text-tinta-500">Nenhuma obra licenciada da empresa no município.</p>
              )}
            </section>
            <article aria-label="Ficha da empresa" className="overflow-hidden rounded-lg border border-tinta-200 bg-white shadow-sm lg:order-1">
              <div className="flex items-center gap-2 border-b border-tinta-100 px-5 py-3">
                <PublicIcon name="file" className="text-marca-700" />
                <h2 className="font-display text-base font-bold text-tinta-900">Dados da inscrição</h2>
              </div>
              <p className="px-5 py-4 text-sm text-tinta-700"><span className="text-tinta-500">Setores:</span> {l.setores.map((s) => SETOR_LABEL[s]).join(', ') || 'Sem setor informado'}</p>

              {l.tipo === 'terceirizada' && !impedida && (
                <div className="border-t border-tinta-100 p-5 text-sm text-tinta-800">
                  <p className="font-semibold text-tinta-900">O que a empresa faz</p>
                  <p className="mt-1">{oQueAEmpresaFaz(l)}</p>
                </div>
              )}

              <dl className="grid gap-x-8 gap-y-4 border-t border-tinta-100 p-5 text-sm sm:grid-cols-2">
                {representante && <div><dt className="text-tinta-500">Representante legal</dt><dd className="text-tinta-900">{caixaNome(representante)}</dd></div>}
                <div><dt className="text-tinta-500">Código CADEX</dt><dd className="tabular font-semibold text-tinta-900">{l.codigo_cadex}</dd></div>
                <div><dt className="text-tinta-500">CNPJ</dt><dd className="tabular text-tinta-900">{formatCnpj(l.cnpj)}</dd></div>
                {inscricao?.processo_numero && (
                  <div><dt className="text-tinta-500">Processo de inscrição</dt><dd className="tabular text-tinta-900">{inscricao.processo_numero}{inscricao.data_requerimento ? `, requerido em ${dataBR(inscricao.data_requerimento)}` : ''}</dd></div>
                )}
                <div><dt className="text-tinta-500">Portaria</dt><dd className="text-tinta-900">{l.portaria_numero ? `${l.portaria_numero}, publicada em ${dataBR(l.portaria_data)}` : 'Ainda não publicada'}</dd></div>
                {l.tipo === 'terceirizada' && l.contratantes.length > 0 && !impedida && (
                  <div className="sm:col-span-2"><dt className="text-tinta-500">Ligada a</dt><dd className="text-tinta-900">{listaComE(l.contratantes)}</dd></div>
                )}
              </dl>

              {responsaveis.length > 0 && (
                <div className="border-t border-tinta-100 p-5 text-sm text-tinta-800">
                  <p className="font-semibold text-tinta-900">Responsável técnico</p>
                  <ul className="mt-2 space-y-1">
                    {responsaveis.map((r) => (
                      <li key={`${r.conselho}-${r.registro_numero}-${r.nome}`}>
                        {caixaNome(r.nome)} · {r.conselho} {r.registro_numero}{r.registro_uf ? `/${r.registro_uf.trim()}` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {(atua?.total || contrata?.total) ? (
                <div className="border-t border-tinta-100 p-5 text-sm text-tinta-800">
                  <p className="font-semibold text-tinta-900">Obras</p>
                  <ul className="mt-2 space-y-1">
                    {atua && atua.total > 0 && (
                      <li>Executou {atua.total} {atua.total === 1 ? 'obra' : 'obras'}{detalheObras(atua)} · <Link to={`/consulta/obras/executora/${encodeURIComponent(chave)}`} className={linkTexto}>Ver obras</Link></li>
                    )}
                    {contrata && contrata.total > 0 && (
                      <li>Contratou {contrata.total} {contrata.total === 1 ? 'obra' : 'obras'}{detalheObras(contrata)} · <Link to={`/consulta/obras/concessionaria/${encodeURIComponent(chave)}`} className={linkTexto}>Ver obras contratadas</Link></li>
                    )}
                  </ul>
                  {recentes.length > 0 && (
                    <ul className="mt-4 divide-y divide-tinta-100 border-t border-tinta-100">
                      {recentes.map((o) => (
                        <li key={o.codigo} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
                          <span className="min-w-0">
                            <span className="block font-medium text-tinta-900">{o.trechos[0]?.logradouro ?? 'Local não informado'}</span>
                            <span className="text-xs text-tinta-500">
                              {SITUACAO_PUBLICA_LABEL[o.situacao]} · Licença {o.numero}{o.inicio_previsto || o.fim_previsto ? ` · ${o.inicio_previsto ? dataBR(o.inicio_previsto) : '—'} a ${o.fim_previsto ? dataBR(o.fim_previsto) : '—'}` : ''}
                            </span>
                          </span>
                          <Link to={`/licenca/${o.codigo}`} className={`${linkTexto} shrink-0 text-sm`}>Ver licença</Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : null}
            </article>
            </div>

            <p className="mt-4 text-xs text-tinta-500">
              Esta ficha mostra só dados da pessoa jurídica e da inscrição. Não exibimos contatos, pessoas físicas,
              veículos nem documentos. Dados em conformidade com a Lei Geral de Proteção de Dados (LGPD).
            </p>
          </>
        )}
      </main>
      <Rodape />
    </div>
  );
}

/** "(2 em andamento ou programadas, 5 encerradas)": só as partes que existem. */
function detalheObras(a: AtuacaoExecutora): string {
  const encerradas = a.total - a.vigentes;
  const partes = [
    a.vigentes > 0 ? `${a.vigentes} em andamento ou ${a.vigentes === 1 ? 'programada' : 'programadas'}` : '',
    encerradas > 0 ? `${encerradas} ${encerradas === 1 ? 'encerrada' : 'encerradas'}` : '',
  ].filter(Boolean);
  return partes.length ? ` (${partes.join(', ')})` : '';
}
