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
import { gerarPdfEmpresaPublica, situacaoDocumentoPublico } from '../lib/empresaPublicaPdf';
import { SITUACAO_PUBLICA_LABEL, atuacaoPorExecutora, buscarObrasPublicas, chaveNome, contratacaoPorContratante, nomeNoMapa, type AtuacaoExecutora, type ObraPublica } from '../lib/obras';
import {
  SETOR_LABEL, SITUACOES_HABILITADAS, TIPO_LABEL,
  buscarFichaPublicaEmpresa, consultaPublica, declaracaoSituacaoPublica, listaComE,
  motivoSemValidadeInscricao, oQueAEmpresaFaz, urlLogo,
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
  const [atuacao, setAtuacao] = useState<Map<string, AtuacaoExecutora>>(new Map());
  const [contratacao, setContratacao] = useState<Map<string, AtuacaoExecutora>>(new Map());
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
      .then((o) => { setObrasCarregadas(true); setObras(o); setAtuacao(atuacaoPorExecutora(o)); setContratacao(contratacaoPorContratante(o)); })
      .catch((erro) => { setErroObras(erro); setAtuacao(new Map()); setContratacao(new Map()); });
  }, []);

  const l = useMemo(
    () => (linhas ?? []).find((x) => x.codigo_cadex.toLowerCase() === codigo.toLowerCase()) ?? null,
    [linhas, codigo],
  );
  const chave = l ? chaveNome(nomeNoMapa(l)) : '';
  const atua = atuacao.get(chave);
  const contrata = contratacao.get(chave);
  const impedida = l ? l.cadastro_ativo === false || !SITUACOES_HABILITADAS.includes(l.situacao) : false;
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
  const valorDaFicha = (valor: string | null | undefined, ausente: string) =>
    ficha ? (valor?.trim() || ausente) : motivoFichaIndisponivel;

  return (
    <div className="cadex-company-sheet flex min-h-svh flex-col bg-tinta-50">
      <Cabecalho />
      <main id="conteudo" tabIndex={-1} className="mx-auto w-full max-w-5xl flex-1 px-4 py-10">
        <Link to="/consulta" className="cadex-company-actions inline-flex items-center gap-1.5 rounded-md border border-tinta-200 bg-white px-3 py-1.5 text-sm font-semibold text-tinta-800 shadow-sm transition-colors hover:border-marca-500 hover:text-marca-700">← Empresas registradas</Link>
        <ErrorNote error={error ?? erroFicha ?? erroObras ?? erroExportacao} />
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
            <div className="mt-4">
              <AcoesFichaPublica
                codigo={l.codigo_cadex}
                onExportar={() => void exportar()}
                exportando={exportando}
                exportacaoDisponivel={Boolean(ficha) && obrasCarregadas}
                pdfPronto={Boolean(pdfPronto)}
              />
            </div>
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
                    {l.cadastro_ativo === false && <span className="text-baixa">Cadastro desativado</span>}
                    <span className="inline-flex items-center gap-1.5"><PublicIcon name="company" width={15} height={15} className="text-marca-700" />{TIPO_LABEL[l.tipo]}</span>
                    {l.validade_ate && (
                      <span className={`inline-flex items-center gap-1.5 tabular ${l.situacao === 'pendente_documentos' ? 'font-medium text-baixa' : ''}`}><PublicIcon name="calendar" width={15} height={15} />Válida até {dataBR(l.validade_ate)}</span>
                    )}
                  </div>
                </div>
              </div>
              <div role="status" className={`flex items-start gap-3 border-t px-5 py-4 sm:px-6 ${impedida ? 'border-baixa/20 bg-baixa/5' : 'border-alta/20 bg-alta/5'}`}>
                <PublicIcon name={impedida ? 'alert' : 'check'} className={`mt-0.5 flex-none ${impedida ? 'text-baixa' : 'text-alta'}`} />
                <div>
                  <p className="font-semibold text-tinta-900">
                    {l.situacao === 'em_analise' ? 'Inscrição em análise no CADEX' : impedida ? 'Inscrição com impedimento no CADEX' : 'Cadastrada no CADEX'}
                  </p>
                  <p className="mt-0.5 text-sm text-tinta-700">
                    {declaracaoSituacaoPublica(l)}
                    {!impedida && l.validade_ate ? ` Válida até ${dataBR(l.validade_ate)}.` : ''}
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
                <p className="px-5 py-4 text-sm text-tinta-700"><span className="text-tinta-500">Setores:</span> {l.setores.map((s) => SETOR_LABEL[s]).join(', ') || 'Não informado'}</p>

                {l.tipo === 'terceirizada' && (
                  <div className="border-t border-tinta-100 p-5 text-sm text-tinta-800">
                    <p className="font-semibold text-tinta-900">O que a empresa faz</p>
                    <p className="mt-1">{oQueAEmpresaFaz(l)}</p>
                  </div>
                )}

                <dl className="grid gap-x-8 gap-y-4 border-t border-tinta-100 p-5 text-sm sm:grid-cols-2">
                  <div><dt className="text-tinta-500">Representante legal</dt><dd className="text-tinta-900">{ficha?.representante ? caixaNome(ficha.representante) : valorDaFicha(null, 'Não cadastrado')}</dd></div>
                  <div><dt className="text-tinta-500">Código CADEX</dt><dd className="tabular font-semibold text-tinta-900">{l.codigo_cadex}</dd></div>
                  <div><dt className="text-tinta-500">CNPJ</dt><dd className="tabular text-tinta-900">{formatCnpj(l.cnpj)}</dd></div>
                  <div><dt className="text-tinta-500">Validade da inscrição</dt><dd className="text-tinta-900">{l.validade_ate ? dataBR(l.validade_ate) : motivoSemValidadeInscricao(l.situacao)}</dd></div>
                  <div><dt className="text-tinta-500">Processo de inscrição</dt><dd className="tabular text-tinta-900">{valorDaFicha(ficha?.processo_numero, 'Não informado')}</dd></div>
                  <div><dt className="text-tinta-500">Data do requerimento</dt><dd className="text-tinta-900">{ficha?.data_requerimento ? dataBR(ficha.data_requerimento) : valorDaFicha(null, 'Não informada')}</dd></div>
                  <div><dt className="text-tinta-500">Portaria</dt><dd className="text-tinta-900">{l.portaria_numero ?? 'Não publicada'}</dd></div>
                  <div><dt className="text-tinta-500">Data de publicação</dt><dd className="text-tinta-900">{l.portaria_data ? dataBR(l.portaria_data) : l.portaria_numero ? 'Não informada' : 'Não publicada'}</dd></div>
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

            <section aria-label="Situação dos documentos" className="mt-6">
              <h2 className="font-display text-lg font-bold text-tinta-900">Documentos da inscrição</h2>
              {ficha ? <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-tinta-200 text-tinta-500"><tr>
                    <th className="py-3 pr-3">Documento</th><th className="px-3">Exigência</th><th className="px-3">Situação</th><th className="pl-3">Validade registrada</th>
                  </tr></thead>
                  <tbody>{ficha.documentos.map((d) => <tr key={d.codigo} className="border-b border-tinta-200">
                    <td className="py-3 pr-3">{d.nome}</td><td className="px-3">{d.obrigatorio ? 'Obrigatório' : 'Opcional'}</td>
                    <td className="px-3">{situacaoDocumentoPublico(d)}</td><td className="pl-3">{d.validade ? dataBR(d.validade) : d.situacao === 'sem_validade' ? 'Não informada' : d.situacao === 'nao_entregue' ? 'Não se aplica: não entregue' : 'Sem validade prevista'}</td>
                  </tr>)}</tbody>
                </table>
              </div> : <p className="mt-3 text-sm text-tinta-600">{motivoFichaIndisponivel}</p>}
            </section>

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
function detalheObras(a: AtuacaoExecutora): string {
  const encerradas = a.total - a.vigentes;
  const partes = [
    a.vigentes > 0 ? `${a.vigentes} em andamento ou ${a.vigentes === 1 ? 'programada' : 'programadas'}` : '',
    encerradas > 0 ? `${encerradas} ${encerradas === 1 ? 'encerrada' : 'encerradas'}` : '',
  ].filter(Boolean);
  return partes.length ? ` (${partes.join(', ')})` : '';
}
