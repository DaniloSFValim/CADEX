import { caixaNome } from '../lib/caixaNome';
import { Cabecalho } from '../components/Cabecalho';
import { Rodape } from '../components/Rodape';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PublicIcon } from '../components/PublicIcon';
import { Indicadores } from '../components/Indicadores';
import { SeloSituacao } from '../components/SeloSituacao';
import { Empty, ErrorNote, inputClass, linkTexto } from '../components/ui';
import { dataBR } from '../components/Situacao';
import { formatCnpj, onlyDigits } from '../lib/cnpj';
import {
  FILTRO_SITUACAO, SETORES, SETOR_LABEL, SITUACOES_HABILITADAS, TIPO_LABEL, atuaNoSetor, consultaPublica, oQueAEmpresaFaz, situacoesDoFiltro, urlLogo,
  type LinhaPublica, type Setor,
} from '../lib/empresas';


/**
 * Consulta pública do CADEX (art. 7º, § 2º): aberta, sem login. Mostra só
 * dados da pessoa jurídica e da inscrição — nenhum contato, pessoa,
 * veículo ou documento.
 *
 * A pergunta da página é "esta empresa pode atuar?": no celular, cada
 * registro é um cartão com o selo da situação no canto superior direito.
 */
export default function Consulta() {
  const [linhas, setLinhas] = useState<LinhaPublica[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busca, setBusca] = useState('');
  const [situacao, setSituacao] = useState('');
  const [setor, setSetor] = useState('');

  useEffect(() => { consultaPublica().then(setLinhas).catch(setError); }, []);
  const filtradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const qDig = onlyDigits(busca);
    return (linhas ?? []).filter((l) =>
      situacoesDoFiltro(situacao).includes(l.situacao)
      && (!setor || atuaNoSetor(l, setor as Setor))
      && (!q || l.razao_social.toLowerCase().includes(q)
          || (l.nome_fantasia ?? '').toLowerCase().includes(q)
          || l.codigo_cadex.toLowerCase().includes(q)
          || (qDig.length >= 3 && l.cnpj.includes(qDig))));
  }, [linhas, busca, situacao, setor]);
  const indicadores = useMemo(() => {
    const l = linhas ?? [];
    return [
      { rotulo: 'Empresas registradas', valor: l.length },
      { rotulo: 'Aptas a atuar', valor: l.filter((x) => x.cadastro_ativo !== false && SITUACOES_HABILITADAS.includes(x.situacao)).length },
      { rotulo: 'Em análise', valor: l.filter((x) => x.situacao === 'em_analise').length },
      { rotulo: 'Setores atendidos', valor: SETORES.filter((s) => l.some((x) => atuaNoSetor(x, s))).length },
    ];
  }, [linhas]);


  return (
    <div className="flex min-h-svh flex-col">
      <Cabecalho />

      <main id="conteudo" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:py-8">
        <Link to="/" className={`${linkTexto} text-sm`}>← Início</Link>
        <header className="mt-4 flex items-start gap-4">
          <span className="grid h-12 w-12 flex-none place-items-center rounded-lg bg-marca-50 text-marca-700"><PublicIcon name="check" width={26} height={26} /></span>
          <div>
            <p className="text-sm font-medium text-tinta-500">Consulta pública</p>
            <h1 className="font-display text-2xl font-bold leading-tight text-tinta-900 sm:text-3xl">Empresas registradas no CADEX</h1>
            <p className="mt-1 max-w-2xl text-sm text-tinta-600">Consulte empresas em todas as situações da inscrição, inclusive em análise, inaptas e vencidas. Pela LGPD, a consulta mostra só dados da empresa e da inscrição.</p>
          </div>
        </header>

        {linhas && (
          <div className="mt-6"><Indicadores itens={indicadores} colunas={4} /></div>
        )}

        <div className="mt-4 grid gap-4 rounded-lg border border-tinta-200 bg-white p-4 shadow-sm sm:grid-cols-[minmax(0,1fr)_200px_200px]">
          <label className="relative flex flex-col gap-1.5 text-sm font-medium text-tinta-700">
            Buscar
            <PublicIcon name="search" className="pointer-events-none absolute bottom-3.5 left-3 text-tinta-400" />
            <input className={`${inputClass} py-3! pl-10! text-base!`}
                   placeholder="Nome, CNPJ ou código CADEX"
                   value={busca} onChange={(e) => setBusca(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-tinta-700">
            Situação
            <select className={`${inputClass} py-3! text-base!`} value={situacao}
                    onChange={(e) => setSituacao(e.target.value)}>
              <option value="">Qualquer situação</option>
              {FILTRO_SITUACAO.map((f) => <option key={f.valor} value={f.valor}>{f.rotulo}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-tinta-700">
            Setor
            <select className={`${inputClass} py-3! text-base!`} value={setor}
                    onChange={(e) => setSetor(e.target.value)}>
              <option value="">Todos os setores</option>
              {SETORES.map((s) => <option key={s} value={s}>{SETOR_LABEL[s]}</option>)}
            </select>
          </label>
        </div>

        <section className="mt-8" aria-live="polite">
          <ErrorNote error={error} />
          {!linhas && !error && (
            <div aria-busy="true" aria-label="Carregando empresas" className="flex flex-col gap-2 motion-safe:animate-pulse">
              {[0, 1, 2, 3, 4, 5].map((k) => <div key={k} className="h-14 rounded-md bg-tinta-200/60" />)}
            </div>
          )}
          {/* Sem filtro, a linha não aparece. */}
          {linhas && filtradas.length !== linhas.length && (
            <p className="mb-3 text-sm text-tinta-500">
              {filtradas.length} de {linhas.length} empresas
            </p>
          )}
          {linhas && filtradas.length === 0 && (
            <Empty>
              {linhas.length === 0
                ? 'Nenhuma empresa inscrita até o momento.'
                : 'Nenhuma empresa corresponde à busca. Confira o CNPJ ou o código CADEX.'}
            </Empty>
          )}

          {/* Uma só tabela: no desktop, linhas com colunas; abaixo de lg, cada linha vira um
              cartão (tipo e situação no topo, CNPJ completo sob o código CADEX, setores ao pé).
              Nada é duplicado no DOM além do CNPJ, que troca de lugar conforme a largura. */}
          {filtradas.length > 0 && (
            <div className="relative lg:overflow-x-auto lg:rounded-lg lg:border lg:border-tinta-200 lg:bg-white lg:shadow-sm">
              <table className="w-full text-left text-sm max-lg:block lg:min-w-[56rem]">
                <caption className="sr-only">Empresas registradas no CADEX</caption>
                <thead className="border-b border-tinta-200 bg-tinta-50 text-xs font-semibold uppercase tracking-wide text-tinta-500 max-lg:hidden">
                  <tr>
                    <th scope="col" className="px-4 py-3">Empresa</th>
                    <th scope="col" className="px-4 py-3">CNPJ</th>
                    <th scope="col" className="px-4 py-3">Tipo</th>
                    <th scope="col" className="px-4 py-3">Setores</th>
                    <th scope="col" className="px-4 py-3">Situação</th>
                  </tr>
                </thead>
                <tbody className="max-lg:grid max-lg:gap-3 sm:max-lg:grid-cols-2 lg:divide-y lg:divide-tinta-100">
                  {filtradas.map((l) => (
                    <tr key={l.codigo_cadex} className="align-top transition-colors hover:bg-marca-50/40 max-lg:flex max-lg:flex-wrap max-lg:content-start max-lg:items-start max-lg:gap-x-3 max-lg:gap-y-3 max-lg:rounded-lg max-lg:border max-lg:border-tinta-200 max-lg:bg-white max-lg:p-4 max-lg:shadow-sm">
                      <td className="max-lg:order-2 max-lg:basis-full max-lg:p-0 lg:px-4 lg:py-3">
                        <div className="flex items-start gap-3">
                          {l.logo_arquivo
                            ? <img src={urlLogo(l.logo_arquivo)} alt="" loading="lazy" className="h-9 w-9 flex-none rounded-sm border border-tinta-200 bg-white object-contain p-0.5" />
                            : <span className="grid h-9 w-9 flex-none place-items-center rounded-sm bg-marca-50 text-marca-700"><PublicIcon name="company" width={18} height={18} /></span>}
                          <div className="min-w-0">
                            <Link to={`/consulta/empresa/${encodeURIComponent(l.codigo_cadex)}`} className="font-semibold leading-snug text-tinta-900 text-pretty underline-offset-2 hover:text-marca-700 hover:underline focus-visible:underline">{caixaNome(l.razao_social)}</Link>
                            {l.nome_fantasia && <div className="text-tinta-600">{caixaNome(l.nome_fantasia)}</div>}
                            <div className="tabular mt-0.5 text-xs font-semibold text-tinta-500">{l.codigo_cadex}</div>
                            <div className="tabular text-xs text-tinta-700 lg:hidden"><span className="text-tinta-500">CNPJ </span>{formatCnpj(l.cnpj)}</div>
                            {!SITUACOES_HABILITADAS.includes(l.situacao) && (
                              <p className="mt-1 text-xs text-baixa">{oQueAEmpresaFaz(l)}</p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="tabular whitespace-nowrap px-4 py-3 font-mono text-xs text-tinta-700 max-lg:hidden">{formatCnpj(l.cnpj)}</td>
                      <td className="whitespace-nowrap text-tinta-700 max-lg:order-1 max-lg:min-w-0 max-lg:flex-1 max-lg:truncate max-lg:p-0 max-lg:text-xs max-lg:font-medium max-lg:leading-6 max-lg:text-tinta-500 lg:px-4 lg:py-3">{TIPO_LABEL[l.tipo]}</td>
                      <td className="max-lg:order-3 max-lg:flex-auto max-lg:p-0 lg:px-4 lg:py-3">
                        <ul className="flex flex-wrap gap-1" aria-label="Setores">
                          {l.setores.map((s) => <li key={s} className="rounded-full bg-tinta-100 px-2 py-0.5 text-xs font-medium text-tinta-700">{SETOR_LABEL[s]}</li>)}
                        </ul>
                      </td>
                      {/* No cartão a célula se desfaz (contents): o selo sobe ao canto superior
                          direito e a validade desce ao pé, ao lado dos setores (ou abaixo deles,
                          se não couber: cada linha do cartão quebra sozinha). */}
                      <td className="max-lg:contents lg:px-4 lg:py-3">
                        <div className="max-lg:order-1 max-lg:shrink-0"><SeloSituacao situacao={l.situacao} /></div>
                        {(l.cadastro_ativo === false || l.validade_ate) && (
                          <div className="max-lg:order-3 max-lg:ml-auto max-lg:self-end max-lg:text-right">
                            {l.cadastro_ativo === false && <p className="mt-1 text-xs text-baixa">Cadastro desativado</p>}
                            {l.validade_ate && (
                              <div className={`tabular mt-1.5 whitespace-nowrap text-xs max-lg:mt-0 ${l.situacao === 'pendente_documentos' ? 'font-medium text-baixa' : 'text-tinta-500'}`}>Válida até {dataBR(l.validade_ate)}</div>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
      <Rodape />
    </div>
  );
}
