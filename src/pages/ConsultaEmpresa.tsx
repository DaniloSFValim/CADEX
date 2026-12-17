import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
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
import { lerBrasao } from '../lib/brasao';
import { gerarPdfEmpresaPublica } from '../lib/empresaPublicaPdf';
import { SITUACAO_PUBLICA_LABEL, buscarObrasPublicas, chaveNome, nomeNoMapa, papelNasObras, participacaoEmObras, type ObraPublica, type ParticipacaoEmObras } from '../lib/obras';
import {
  SETOR_LABEL, TIPO_LABEL,
  buscarFichaPublicaEmpresa, consultaPublica, declaracaoSituacaoPublica, habilitadaParaAtuar, listaComE,
  motivoSemValidadeInscricao, oQueAEmpresaFaz, seloPublico, urlLogo,
  type FichaPublicaEmpresa, type LinhaPublica,
} from '../lib/empresas';

/**
 * Ficha pública de uma empresa inscrita (LGPD: finalidade e necessidade). Mostra dados da
 * pessoa jurídica, inscrição e responsáveis profissionais já públicos. Não há CPF, contatos,
 * endereço de sede, funcionários, veículos, arquivos ou observações internas.
 */
const MiniMapaEmpresa = lazy(() => import('../components/MiniMapaEmpresa'));

export default function ConsultaEmpresa() {
  const { codigo = '' } = useParams();
  const [linhas, setLinhas] = useState<LinhaPublica[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [ficha, setFicha] = useState<FichaPublicaEmpresa | null>(null);
  const [erroFicha, setErroFicha] = useState<unknown>(null);
  const [erroExportacao, setErroExportacao] = useState<unknown>(null);
  const [exportando, setExportando] = useState(false);
  const [pdfPronto, setPdfPronto] = useState<Blob | null>(null);
  const [obrasCarregadas, setObrasCarregadas] = useState(false);
  const [erroObras, setErroObras] = useState<unknown>(null);
  const [obras, setObras] = useState<ObraPublica[]>([]);

  useEffect(() => { consultaPublica().then(setLinhas).catch(setError); }, []);
  useEffect(() => {
    if (!codigo) return;
    let ativo = true;
    setFicha(null);
    setPdfPronto(null);
    setErroFicha(null);
    buscarFichaPublicaEmpresa(codigo)
      .then((dados) => { if (ativo) setFicha(dados); })
      .catch((erro) => { if (ativo) setErroFicha(erro); });
    return () => { ativo = false; };
  }, [codigo]);
  useEffect(() => {
    buscarObrasPublicas()
      .then((o) => { setObrasCarregadas(true); setObras(o); })
      .catch((erro) => { setErroObras(erro); setObras([]); });
  }, []);

  const l = useMemo(
    () => (linhas ?? []).find((x) => x.codigo_cadex.toLowerCase() === codigo.toLowerCase()) ?? null,
    [linhas, codigo],
  );
  const chave = l ? chaveNome(nomeNoMapa(l)) : '';
  const participacao = useMemo(() => participacaoEmObras(obras, chave), [obras, chave]);
  const impedida = l ? !habilitadaParaAtuar(l) : false;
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

  async function exportar() {
    if (!l || !ficha || !obrasCarregadas) return;
    if (pdfPronto) {
      const nome = `extrato-${l.codigo_cadex.toLowerCase()}.pdf`;
      const file = new File([pdfPronto], nome, { type: 'application/pdf' });
      if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], title: l.razao_social }); return; }
        catch (erro) { if ((erro as DOMException).name === 'AbortError') return; }
      }
      const url = URL.createObjectURL(pdfPronto);
      const a = document.createElement('a');
      a.href = url;
      a.download = nome;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      return;
    }
    setExportando(true);
    setErroExportacao(null);
    try {
      const logo = await lerBrasao();
      const bytes = await gerarPdfEmpresaPublica({
        empresa: l, ficha, obrasLicenciadas: licenciadas.length,
        obrasEmAndamento: emAndamento, emitidoEm: new Date().toISOString(),
      }, logo);
      setPdfPronto(new Blob([bytes], { type: 'application/pdf' }));
    } catch (erro) { setErroExportacao(erro); }
    finally { setExportando(false); }
  }

  const motivoFichaIndisponivel = erroFicha ? 'Não foi possível consultar agora' : 'Carregando…';
  const tituloSituacao = !l ? '' : seloPublico(l) === 'em_analise' ? 'Inscrição em análise no CADEX' : impedida ? 'Inscrição com impedimento no CADEX' : 'Cadastrada no CADEX';

  return (
    <div className="cadex-company-sheet flex min-h-svh flex-col bg-tinta-50">
      <Cabecalho />
      <main id="conteudo" tabIndex={-1} className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:py-8">
        {/* A aba "Empresas executoras" do cabeçalho fica marcada aqui e é o caminho de volta à lista. */}
        <ErrorNote error={error ?? erroFicha ?? erroObras ?? erroExportacao} />
        {!linhas && !error && (
          <div aria-busy="true" aria-label="Carregando a ficha" className="motion-safe:animate-pulse">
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
          <div className="cartao p-6">
            <p className="text-tinta-800">Não encontramos esta empresa na consulta pública.</p>
          </div>
        )}

        {l && (
          <>
            {/* Cabeçalho: quem é, a situação e, ao pé, as ações sobre a ficha (link e extrato). */}
            <header className="overflow-hidden rounded-lg border border-tinta-200 bg-white shadow-sm">
              <div className={`h-1.5 ${impedida ? 'bg-baixa' : 'bg-alta'}`} aria-hidden="true" />
              <div className="flex flex-wrap items-start gap-4 p-5 sm:p-6">
                {l.logo_arquivo && (
                  <img src={urlLogo(l.logo_arquivo)} alt="" className="h-16 w-16 flex-none rounded-md border border-tinta-200 bg-white object-contain p-1" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-tinta-500">Ficha pública · {TIPO_LABEL[l.tipo]}</p>
                  <h1 className="mt-0.5 font-display text-2xl font-bold leading-tight text-tinta-900 sm:text-3xl">{caixaNome(l.razao_social)}</h1>
                  {l.nome_fantasia && <p className="mt-0.5 text-sm text-tinta-500">{caixaNome(l.nome_fantasia)}</p>}
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-tinta-700">
                    <SeloSituacao situacao={seloPublico(l)} grande />
                    {l.validade_ate && (
                      <span className={`inline-flex items-center gap-1.5 tabular ${l.situacao === 'pendente_documentos' ? 'font-medium text-baixa' : ''}`}><PublicIcon name="calendar" width={15} height={15} />Válida até {dataBR(l.validade_ate)}</span>
                    )}
                  </div>
                </div>
              </div>
              <div role="status" className={`flex items-start gap-3 border-t px-5 py-4 sm:px-6 ${impedida ? 'border-baixa/20 bg-baixa-suave' : 'border-alta/20 bg-alta-suave'}`}>
                <PublicIcon name={impedida ? 'alert' : 'check'} className={`mt-0.5 flex-none ${impedida ? 'text-baixa' : 'text-alta'}`} />
                <div>
                  <p className="font-semibold text-tinta-900">{tituloSituacao}</p>
                  <p className="mt-0.5 text-sm text-tinta-700">
                    {semTituloRepetido(declaracaoSituacaoPublica(l), tituloSituacao)}
                    {/* Só completa com o impedimento quando a declaração ainda não o disse. */}
                    {impedida && !/não pode atuar/i.test(declaracaoSituacaoPublica(l)) && <> {oQueAEmpresaFaz(l)}</>}
                  </p>
                </div>
              </div>
              <div className="border-t border-tinta-100 px-5 py-4 sm:px-6">
                <AcoesFichaPublica
                  codigo={l.codigo_cadex}
                  onExportar={() => void exportar()}
                  exportando={exportando}
                  exportacaoDisponivel={Boolean(ficha) && obrasCarregadas}
                  pdfPronto={Boolean(pdfPronto)}
                />
              </div>
            </header>

            {/* Sem obra, os números seriam dois zeros: o quadro de obras já diz que não há nenhuma. */}
            {licenciadas.length > 0 && <div className="mt-4">
              <Indicadores itens={[
                { rotulo: 'Obras licenciadas e executadas no município', valor: licenciadas.length },
                { rotulo: 'Em andamento hoje', valor: emAndamento, tom: 'alta' },
              ]} />
            </div>}

            <div className="mt-4 grid items-start gap-4 lg:grid-cols-[1fr_1.1fr]">
              <article aria-label="Ficha da empresa" className="overflow-hidden rounded-lg border border-tinta-200 bg-white shadow-sm">
                <div className="flex items-center gap-2 border-b border-tinta-100 px-5 py-3">
                  <PublicIcon name="file" className="text-marca-700" />
                  <h2 className="font-display text-base font-bold text-tinta-900">Dados da inscrição</h2>
                </div>

                {l.tipo === 'terceirizada' && (
                  <div className="border-b border-tinta-100 p-5 text-sm text-tinta-800">
                    <p className="font-semibold text-tinta-900">O que a empresa faz</p>
                    <p className="mt-1">{oQueAEmpresaFaz(l)}</p>
                  </div>
                )}

                {/* Só o que está preenchido: campo vazio repetido ("Não informado") só polui a ficha. */}
                <dl className="grid gap-x-8 gap-y-4 p-5 text-sm sm:grid-cols-2">
                  <div><dt className="text-tinta-500">Código CADEX</dt><dd className="tabular font-semibold text-tinta-900">{l.codigo_cadex}</dd></div>
                  <div><dt className="text-tinta-500">CNPJ</dt><dd className="tabular text-tinta-900">{formatCnpj(l.cnpj)}</dd></div>
                  <div className="sm:col-span-2"><dt className="text-tinta-500">Setores</dt><dd className="text-tinta-900">{l.setores.map((s) => SETOR_LABEL[s]).join(', ') || 'Não informado'}</dd></div>
                  {!l.validade_ate && (
                    <div className="sm:col-span-2"><dt className="text-tinta-500">Validade da inscrição</dt><dd className="text-tinta-900">{motivoSemValidadeInscricao(l.situacao)}</dd></div>
                  )}
                  <div><dt className="text-tinta-500">Portaria</dt><dd className="text-tinta-900">{l.portaria_numero ? `${l.portaria_numero}${l.portaria_data ? `, de ${dataBR(l.portaria_data)}` : ''}` : 'Não publicada'}</dd></div>
                  {ficha?.processo_numero?.trim() && (
                    <div><dt className="text-tinta-500">Processo de inscrição</dt><dd className="tabular text-tinta-900">{ficha.processo_numero}</dd></div>
                  )}
                  {ficha?.data_requerimento && (
                    <div><dt className="text-tinta-500">Data do requerimento</dt><dd className="text-tinta-900">{dataBR(ficha.data_requerimento)}</dd></div>
                  )}
                  {ficha?.representante && (
                    <div><dt className="text-tinta-500">Representante legal</dt><dd className="text-tinta-900">{caixaNome(ficha.representante)}</dd></div>
                  )}
                  {l.tipo === 'terceirizada' && (
                    <div className="sm:col-span-2"><dt className="text-tinta-500">Contratantes ativas</dt><dd className="text-tinta-900">{l.contratantes.length > 0 ? listaComE(l.contratantes) : 'Nenhuma contratante ativa vinculada'}</dd></div>
                  )}
                </dl>

                <div className="border-t border-tinta-100 p-5 text-sm text-tinta-800">
                  <p className="font-semibold text-tinta-900">Responsáveis técnicos ativos</p>
                  {ficha && ficha.responsaveis.length > 0 ? (
                    <ul className="mt-2 space-y-1">
                      {ficha.responsaveis.map((r) => (
                        <li key={`${r.conselho}-${r.registro_numero}-${r.nome}`}>
                          {caixaNome(r.nome)} · {r.conselho} {r.registro_numero}{r.registro_uf ? `/${r.registro_uf.trim()}` : ''}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-tinta-600">{ficha ? 'Nenhum responsável técnico ativo cadastrado.' : motivoFichaIndisponivel}</p>
                  )}
                </div>
              </article>

              {/* Obras juntas: o mapa e, logo abaixo, a relação com o link para todas. */}
              <section aria-label="Obras licenciadas no município" className="cadex-company-map overflow-hidden rounded-lg border border-tinta-200 bg-white shadow-sm">
                <div className="flex items-center gap-2 border-b border-tinta-100 px-5 py-3">
                  <PublicIcon name="map" className="text-marca-700" />
                  <h2 className="font-display text-base font-bold text-tinta-900">Obras licenciadas no município</h2>
                </div>
                {licenciadas.length > 0 && (
                  <Suspense fallback={<div className="h-72 bg-tinta-100" />}><MiniMapaEmpresa obras={licenciadas} /></Suspense>
                )}
                {participacao.total > 0 ? (
                  <div className="p-5 text-sm text-tinta-800">
                    <p>
                      {participacao.total} {participacao.total === 1 ? 'obra licenciada' : 'obras licenciadas'}{detalheObras(participacao)}: {papelNasObras(participacao)}
                      {participacao.executou > 0 && (participacao.contratou === 0 || participacao.ambas === participacao.total) ? (
                        <> · <Link to={`/consulta/obras/executora/${encodeURIComponent(chave)}`} className={linkTexto}>Ver obras</Link></>
                      ) : participacao.executou === 0 ? (
                        <> · <Link to={`/consulta/obras/concessionaria/${encodeURIComponent(chave)}`} className={linkTexto}>Ver obras</Link></>
                      ) : (
                        <> · <Link to={`/consulta/obras/executora/${encodeURIComponent(chave)}`} className={linkTexto}>Ver as executadas</Link>
                          {' · '}<Link to={`/consulta/obras/concessionaria/${encodeURIComponent(chave)}`} className={linkTexto}>Ver as contratadas</Link></>
                      )}
                    </p>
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
                ) : (
                  <p className="px-5 py-10 text-center text-sm text-tinta-500">Nenhuma obra licenciada da empresa no município.</p>
                )}
              </section>
            </div>

            <p className="mt-4 text-xs text-tinta-500">
              Esta ficha mostra dados da pessoa jurídica, da inscrição e dos responsáveis profissionais já publicados.
              Não exibimos CPF, contatos, endereço de sede, funcionários, veículos, arquivos ou observações internas. Dados minimizados conforme a LGPD.
            </p>
          </>
        )}
      </main>
      <Rodape />
    </div>
  );
}

/** "(2 em andamento ou programadas, 5 encerradas)": só as partes que existem. */
function detalheObras(a: ParticipacaoEmObras): string {
  const encerradas = a.total - a.vigentes;
  const partes = [
    a.vigentes > 0 ? `${a.vigentes} em andamento ou ${a.vigentes === 1 ? 'programada' : 'programadas'}` : '',
    encerradas > 0 ? `${encerradas} ${encerradas === 1 ? 'encerrada' : 'encerradas'}` : '',
  ].filter(Boolean);
  return partes.length ? ` (${partes.join(', ')})` : '';
}

/** A declaração começa, às vezes, com o próprio título ("Cadastrada no CADEX. Em dia…"): não repete. */
function semTituloRepetido(texto: string, titulo: string): string {
  return titulo && texto.startsWith(`${titulo}.`) ? texto.slice(titulo.length + 1).trim() : texto;
}
