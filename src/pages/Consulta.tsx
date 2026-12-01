import { caixaNome } from '../lib/caixaNome';
import { AbasConsulta } from '../components/AbasConsulta';
import { Cabecalho } from '../components/Cabecalho';
import { Rodape } from '../components/Rodape';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Empty, ErrorNote, Spinner, Titulo, inputClass, linkTexto } from '../components/ui';
import { atuacaoPorExecutora, buscarObrasPublicas, chaveNome, contratacaoPorContratante, nomeNoMapa, type AtuacaoExecutora } from '../lib/obras';
import { BARRA, dataBR } from '../components/Situacao';
import { SITUACAO_LABEL, type SituacaoEfetiva } from '../lib/empresas';

/** Fundo suave e selo cheio por situação: a cor do cartão diz a situação de longe. */
const FUNDO_CARTAO: Record<SituacaoEfetiva, string> = {
  deferida: 'bg-alta/5', apta: 'bg-alta/5', em_saneamento: 'bg-alta/5',
  em_analise: 'bg-atencao/5', inapta: 'bg-baixa/5', vencida: 'bg-baixa/5',
};
const SELO_CARTAO: Record<SituacaoEfetiva, string> = {
  deferida: 'bg-alta', apta: 'bg-alta', em_saneamento: 'bg-alta',
  em_analise: 'bg-atencao', inapta: 'bg-baixa', vencida: 'bg-baixa',
};
import { formatCnpj, onlyDigits } from '../lib/cnpj';
import {
  FILTRO_SITUACAO, SETORES, SETOR_LABEL, SITUACOES_HABILITADAS, TIPO_LABEL, atuaNoSetor, consultaPublica, listaComE, oQueAEmpresaFaz, situacoesDoFiltro, urlLogo,
  type LinhaPublica, type Setor,
} from '../lib/empresas';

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
  // O que cada executora já fez, a partir das obras do mapa. Se falhar, a lista de empresas continua.
  const [atuacao, setAtuacao] = useState<Map<string, AtuacaoExecutora>>(new Map());
  const [contratacao, setContratacao] = useState<Map<string, AtuacaoExecutora>>(new Map());
  useEffect(() => {
    buscarObrasPublicas()
      .then((o) => { setAtuacao(atuacaoPorExecutora(o)); setContratacao(contratacaoPorContratante(o)); })
      .catch(() => { setAtuacao(new Map()); setContratacao(new Map()); });
  }, []);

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

  const temLogo = filtradas.some((l) => l.logo_arquivo);

  return (
    <div className="flex min-h-svh flex-col">
      <Cabecalho />

      <main id="conteudo" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 py-12">
        <Titulo
          trilha="Consulta pública"
          titulo="Empresas registradas no CADEX"
          descricao="Antes de uma obra na via pública, confira se a empresa está apta a atuar."
        />

        <AbasConsulta />

        <div className="mt-6 grid gap-3 sm:grid-cols-[1fr_220px_220px]">
          <input className={`${inputClass} py-3! text-base!`}
                 placeholder="Nome da empresa, CNPJ ou código CADEX"
                 value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar empresa" />
          <select className={`${inputClass} py-3! text-base!`} value={situacao}
                  onChange={(e) => setSituacao(e.target.value)} aria-label="Situação">
            <option value="">Qualquer situação</option>
            {/* O público só vê empresas deferidas ou aptas: as outras opções nunca trariam resultado. */}
            {FILTRO_SITUACAO.filter((f) => f.valor === 'deferida' || f.valor === 'apta')
              .map((f) => <option key={f.valor} value={f.valor}>{f.rotulo}</option>)}
          </select>
          <select className={`${inputClass} py-3! text-base!`} value={setor}
                  onChange={(e) => setSetor(e.target.value)} aria-label="Setor">
            <option value="">Todos os setores</option>
            {SETORES.map((s) => <option key={s} value={s}>{SETOR_LABEL[s]}</option>)}
          </select>
        </div>

        <section className="mt-8" aria-live="polite">
          <ErrorNote error={error} />
          {!linhas && !error && <Spinner />}
          {/* Sem filtro, a linha não aparece. */}
          {linhas && filtradas.length !== linhas.length && (
            <p className="mb-3 text-sm text-tinta-500">
              {filtradas.length} de {linhas.length} empresas
            </p>
          )}
          {linhas && filtradas.length === 0 && (
            <div className="cartao">
              <Empty>
                {linhas.length === 0
                  ? 'Nenhuma empresa inscrita até o momento.'
                  : 'Nenhuma empresa corresponde à busca. Confira o CNPJ ou o código CADEX.'}
              </Empty>
            </div>
          )}

          {filtradas.length > 0 && (
            <ul className="cartao divide-y divide-tinta-100 overflow-hidden"> {/* taste-skill-ignore: lista tabular de empresas */}
              {filtradas.map((l) => (
                <li key={l.codigo_cadex}
                    className={`grid gap-x-6 gap-y-2 border-l-[6px] px-5 py-4 lg:grid-cols-[160px_minmax(0,1fr)_200px_200px] ${BARRA[l.situacao]} ${FUNDO_CARTAO[l.situacao]}`}>
                  <div>
                    <span className={`inline-flex items-center rounded-full px-3 py-1 text-sm font-bold text-white ${SELO_CARTAO[l.situacao]}`}>
                      {SITUACAO_LABEL[l.situacao]}
                    </span>
                    {l.validade_ate && (
                      <div className={`tabular mt-1.5 text-xs ${l.situacao === 'vencida' ? 'font-medium text-baixa' : 'text-tinta-500'}`}>
                        Válida até {dataBR(l.validade_ate)}
                      </div>
                    )}
                  </div>

                  <div className="flex min-w-0 gap-3">
                    {temLogo && (l.logo_arquivo
                      ? <img src={urlLogo(l.logo_arquivo)} alt="" loading="lazy"
                             className="h-10 w-10 flex-none rounded-sm border border-tinta-200 bg-white object-contain p-0.5" />
                      : <span className="h-10 w-10 flex-none" aria-hidden />)}
                    <div className="min-w-0">
                      <div className="font-semibold text-tinta-900">{caixaNome(l.razao_social)}</div>
                      {l.nome_fantasia && <div className="text-sm text-tinta-600">{caixaNome(l.nome_fantasia)}</div>}
                      <div className="mt-0.5 text-sm text-tinta-500">
                        {TIPO_LABEL[l.tipo]}
                      </div>
                      <OQueFaz linha={l} atuacao={atuacao.get(chaveNome(nomeNoMapa(l)))}
                               contratou={contratacao.get(chaveNome(nomeNoMapa(l)))} />
                    </div>
                  </div>

                  <dl className="tabular text-sm">
                    <dt className="sr-only">Código CADEX</dt>
                    <dd className="font-semibold text-tinta-800">{l.codigo_cadex}</dd>
                    <dt className="sr-only">CNPJ</dt>
                    <dd className="text-tinta-600">{formatCnpj(l.cnpj)}</dd>
                  </dl>
                  <Link to={`/consulta/empresa/${encodeURIComponent(l.codigo_cadex)}`} className={`${linkTexto} mt-2 inline-block text-sm`}>Ver ficha da empresa</Link>

                  <div className="text-sm text-tinta-600">
                    {l.portaria_numero && <>{l.portaria_numero}<div className="text-xs text-tinta-500">publicada em {dataBR(l.portaria_data)}</div></>}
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

/** O que a empresa já executou e contratou, em uma linha cada. A descrição só aparece se a empresa estiver impedida. */
function OQueFaz({ linha: l, atuacao, contratou }: {
  linha: LinhaPublica; atuacao: AtuacaoExecutora | undefined; contratou: AtuacaoExecutora | undefined;
}) {
  const chave = encodeURIComponent(chaveNome(nomeNoMapa(l)));
  const impedida = !SITUACOES_HABILITADAS.includes(l.situacao);
  const obras = (n: number) => `${n} obra${n === 1 ? '' : 's'}`;
  const ligada = !impedida && l.tipo === 'terceirizada' && l.contratantes.length > 0;
  const executou = atuacao && atuacao.total > 0;
  const contratouObras = contratou && contratou.total > 0;
  // A atuação fica recolhida: a linha só mostra o que a empresa precisa saber de imediato.
  const temAtuacao = ligada || executou || contratouObras;
  return (
    <div className="mt-1.5 space-y-1 text-sm text-tinta-700">
      {impedida && <p className="text-baixa">{oQueAEmpresaFaz(l)}</p>}
      {temAtuacao && (
        <details>
          <summary className="cursor-pointer select-none text-sm font-medium text-marca-700 hover:underline">Atuação nas obras</summary>
          <div className="mt-1 space-y-0.5 border-l-2 border-tinta-200 pl-3">
            {ligada && <p>Ligada a {listaComE(l.contratantes)}</p>}
            {executou && (
              <p>
                Executou {obras(atuacao.total)} · <Link to={`/consulta/obras/executora/${chave}`} className={linkTexto}>Ver obras</Link>
              </p>
            )}
            {contratouObras && (
              <p>
                Contratou {obras(contratou.total)} · <Link to={`/consulta/obras/concessionaria/${chave}`} className={linkTexto}>Ver obras contratadas</Link>
              </p>
            )}
          </div>
        </details>
      )}
    </div>
  );
}
