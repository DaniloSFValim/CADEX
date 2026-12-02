import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { Cabecalho } from '../components/Cabecalho';
import { Rodape } from '../components/Rodape';
import { ErrorNote, Titulo, linkTexto } from '../components/ui';
import { dataBR } from '../components/Situacao';
import { caixaNome } from '../lib/caixaNome';
import { formatCnpj } from '../lib/cnpj';
import { SITUACAO_PUBLICA_LABEL, atuacaoPorExecutora, buscarObrasPublicas, chaveNome, contratacaoPorContratante, nomeNoMapa, type AtuacaoExecutora, type ObraPublica } from '../lib/obras';
import {
  SETOR_LABEL, SITUACAO_LABEL, SITUACOES_HABILITADAS, TIPO_LABEL, consultaPublica, listaComE, oQueAEmpresaFaz, urlLogo,
  type LinhaPublica,
} from '../lib/empresas';

/**
 * Ficha pública de uma empresa inscrita (LGPD: finalidade e necessidade). Mostra só dados da
 * pessoa jurídica e da inscrição, que já aparecem na consulta. Não há contato, pessoa física,
 * veículo, documento nem endereço de sede aqui.
 */
const emCaixaNormal = (t: string) => t.charAt(0) + t.slice(1).toLowerCase();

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

  return (
    <div className="flex min-h-svh flex-col bg-tinta-50">
      <Cabecalho />
      <main id="conteudo" tabIndex={-1} className="mx-auto w-full max-w-3xl flex-1 px-4 py-12">
        <Link to="/consulta" className={`${linkTexto} text-sm`}>← Empresas registradas</Link>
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
            <Titulo trilha="Ficha pública" titulo={caixaNome(l.razao_social)} descricao={l.nome_fantasia ? caixaNome(l.nome_fantasia) : undefined} />

            {/* A pergunta da página primeiro: a empresa pode atuar? */}
            <div role="status" className={`mt-6 flex items-start gap-3 rounded-superficie p-5 ${impedida ? 'bg-baixa/10 text-baixa' : 'bg-alta/10 text-tinta-900'}`}>
              <span aria-hidden="true" className={`mt-1.5 h-3 w-3 flex-none rounded-full ${impedida ? 'bg-baixa' : 'bg-alta'}`} />
              <div>
                <p className="text-lg font-semibold">{impedida ? 'Não pode atuar nas vias públicas de Niterói' : 'Pode atuar nas vias públicas de Niterói'}</p>
                <p className="mt-0.5 text-sm text-tinta-700">
                  Inscrição {emCaixaNormal(SITUACAO_LABEL[l.situacao]).toLowerCase()} no CADEX
                  {l.validade_ate ? `, válida até ${dataBR(l.validade_ate)}` : ''}.
                  {impedida && <> {oQueAEmpresaFaz(l)}</>}
                </p>
              </div>
            </div>

            <article aria-label="Ficha da empresa" className="mt-4 cartao overflow-hidden">
              <div className="flex flex-wrap items-start gap-4 p-5">
                {l.logo_arquivo && (
                  <img src={urlLogo(l.logo_arquivo)} alt="" className="h-14 w-14 flex-none rounded-sm border border-tinta-200 bg-white object-contain p-1" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-tinta-700">{TIPO_LABEL[l.tipo]} · {l.setores.map((s) => SETOR_LABEL[s]).join(', ') || 'Sem setor informado'}</p>
                </div>
              </div>

              {l.tipo === 'terceirizada' && !impedida && (
                <div className="border-t border-tinta-100 p-5 text-sm text-tinta-800">
                  <p className="font-semibold text-tinta-900">O que a empresa faz</p>
                  <p className="mt-1">{oQueAEmpresaFaz(l)}</p>
                </div>
              )}

              <dl className="grid gap-x-8 gap-y-4 border-t border-tinta-100 p-5 text-sm sm:grid-cols-2">
                <div><dt className="text-tinta-500">Situação</dt><dd className="font-semibold text-tinta-900">{emCaixaNormal(SITUACAO_LABEL[l.situacao])}</dd></div>
                {representante && <div><dt className="text-tinta-500">Representante legal</dt><dd className="text-tinta-900">{caixaNome(representante)}</dd></div>}
                <div><dt className="text-tinta-500">Código CADEX</dt><dd className="tabular font-semibold text-tinta-900">{l.codigo_cadex}</dd></div>
                <div><dt className="text-tinta-500">CNPJ</dt><dd className="tabular text-tinta-900">{formatCnpj(l.cnpj)}</dd></div>
                {l.validade_ate && (
                  <div><dt className="text-tinta-500">Válida até</dt><dd className={`tabular ${l.situacao === 'vencida' ? 'font-medium text-baixa' : 'text-tinta-900'}`}>{dataBR(l.validade_ate)}</dd></div>
                )}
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
