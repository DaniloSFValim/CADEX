import { caixaNome } from '../lib/caixaNome';
import { Cabecalho } from '../components/Cabecalho';
import { Rodape } from '../components/Rodape';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PublicIcon } from '../components/PublicIcon';
import { Empty, ErrorNote, Titulo, inputClass, linkTexto } from '../components/ui';
import { dataBR } from '../components/Situacao';
import { formatCnpj, onlyDigits } from '../lib/cnpj';
import {
  FILTRO_SITUACAO, SETORES, SETOR_LABEL, SITUACAO_LABEL, SITUACOES_HABILITADAS, TIPO_LABEL, atuaNoSetor, consultaPublica, oQueAEmpresaFaz, situacoesDoFiltro, urlLogo,
  type LinhaPublica, type Setor, type SituacaoEfetiva,
} from '../lib/empresas';

/** A cor fica só no ponto da situação: o texto diz a situação sem depender da cor. */
const SELO_SITUACAO: Record<SituacaoEfetiva, string> = {
  deferida: 'bg-alta/10 text-alta ring-alta/25', apta: 'bg-alta/10 text-alta ring-alta/25', em_saneamento: 'bg-alta/10 text-alta ring-alta/25',
  em_analise: 'bg-atencao/10 text-atencao ring-atencao/25', inapta: 'bg-baixa/10 text-baixa ring-baixa/25', vencida: 'bg-baixa/10 text-baixa ring-baixa/25',
};
const PONTO_SITUACAO: Record<SituacaoEfetiva, string> = {
  deferida: 'bg-alta', apta: 'bg-alta', em_saneamento: 'bg-alta',
  em_analise: 'bg-atencao', inapta: 'bg-baixa', vencida: 'bg-baixa',
};

/**
 * Consulta pública do CADEX (art. 7º, § 2º): aberta, sem login. Mostra só
 * dados da pessoa jurídica e da inscrição — nenhum contato, pessoa,
 * veículo ou documento.
 *
 * A pergunta da página é "esta empresa pode atuar?": cada registro abre
 * pela situação, marcada com um filete na cor dela.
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
      { icone: 'company' as const, rotulo: 'Empresas registradas', valor: l.length },
      { icone: 'check' as const, rotulo: 'Aptas a atuar', valor: l.filter((x) => SITUACOES_HABILITADAS.includes(x.situacao)).length },
      { icone: 'layers' as const, rotulo: 'Setores atendidos', valor: SETORES.filter((s) => l.some((x) => atuaNoSetor(x, s))).length },
    ];
  }, [linhas]);


  return (
    <div className="flex min-h-svh flex-col">
      <Cabecalho />

      <main id="conteudo" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:py-8">
        <Titulo
          trilha="Consulta pública"
          titulo="Empresas registradas no CADEX"
          descricao="Antes de uma obra na via pública, confira se a empresa está apta a atuar."
        />


        {linhas && (
          <dl className="mt-6 grid gap-3 sm:grid-cols-3">
            {indicadores.map((k) => (
              <div key={k.rotulo} className="flex items-center gap-3 rounded-lg border border-tinta-200 bg-white p-4 shadow-sm">
                <span className="grid h-10 w-10 place-items-center rounded-md bg-marca-50 text-marca-700"><PublicIcon name={k.icone} /></span>
                <div><dt className="text-xs font-medium text-tinta-500">{k.rotulo}</dt><dd className="tabular text-2xl font-bold text-tinta-900">{k.valor}</dd></div>
              </div>
            ))}
          </dl>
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
              {/* O público só vê empresas deferidas ou aptas: as outras opções nunca trariam resultado. */}
              {FILTRO_SITUACAO.filter((f) => f.valor === 'deferida' || f.valor === 'apta')
                .map((f) => <option key={f.valor} value={f.valor}>{f.rotulo}</option>)}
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
            <ul aria-busy="true" aria-label="Carregando empresas" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 motion-safe:animate-pulse">
              {[0, 1, 2, 3, 4, 5].map((k) => <li key={k} className="h-44 rounded-superficie bg-tinta-200/60" />)}
            </ul>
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

          {filtradas.length > 0 && (
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {filtradas.map((l) => (
                <li key={l.codigo_cadex} className="relative flex flex-col rounded-lg border border-tinta-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-marca-500 hover:shadow-md focus-within:border-marca-500">
                  <div className="flex items-start justify-between gap-3">
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${SELO_SITUACAO[l.situacao]}`}>
                      <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${PONTO_SITUACAO[l.situacao]}`} />
                      {SITUACAO_LABEL[l.situacao]}
                    </span>
                    {l.logo_arquivo && (
                      <img src={urlLogo(l.logo_arquivo)} alt="" loading="lazy"
                           className="h-10 w-10 flex-none rounded-sm border border-tinta-200 bg-white object-contain p-0.5" />
                    )}
                  </div>
                  {l.validade_ate && (
                    <div className={`tabular mt-1.5 text-xs ${l.situacao === 'vencida' ? 'font-medium text-baixa' : 'text-tinta-500'}`}>
                      Válida até {dataBR(l.validade_ate)}
                    </div>
                  )}

                  <h3 className="mt-3 text-base font-semibold leading-snug text-tinta-900 text-pretty">{caixaNome(l.razao_social)}</h3>
                  {l.nome_fantasia && <div className="text-sm text-tinta-600">{caixaNome(l.nome_fantasia)}</div>}
                  <div className="mb-4 mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-tinta-700"><PublicIcon name="company" width={15} height={15} className="text-marca-700" />{TIPO_LABEL[l.tipo]}</div>
                  {!SITUACOES_HABILITADAS.includes(l.situacao) && (
                    <p className="mt-2 text-sm text-baixa">{oQueAEmpresaFaz(l)}</p>
                  )}

                  <div className="mt-auto border-t border-tinta-100 pt-3">
                    <dl className="tabular flex gap-4 text-xs text-tinta-600">
                      <div><dt className="sr-only">Código CADEX</dt><dd className="font-semibold text-tinta-800">{l.codigo_cadex}</dd></div>
                      <div><dt className="sr-only">CNPJ</dt><dd>{formatCnpj(l.cnpj)}</dd></div>
                    </dl>
                    <Link to={`/consulta/empresa/${encodeURIComponent(l.codigo_cadex)}`} className={`${linkTexto} mt-3 inline-block text-sm after:absolute after:inset-0 after:rounded-superficie after:content-['']`}>Ver ficha da empresa</Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
      <Rodape />
    </div>
  );
}
