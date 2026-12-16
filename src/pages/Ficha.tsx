import { caixaNome } from '../lib/caixaNome';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button, ErrorNote, Spinner } from '../components/ui';
import { useAuth } from '../lib/auth';
import { lerBrasao } from '../lib/brasao';
import {
  buscarEmpresa, tiposDaEmpresa, hojeISO, listarDaEmpresa, listarDocumentos, listarEmpresas, listarHistorico,
  listarTiposDocumento, listarVinculos,
} from '../lib/empresas';
import { SECOES_FICHA, gerarPdfFichaEmpresa, montarFicha, type BlocoFicha, type DadosFicha, type SecaoFicha } from '../lib/fichaEmpresa';
import { listarOrgaos } from '../lib/orgaos';

/**
 * Ficha interna da empresa. A tela mostra o conteúdo; o arquivo é sempre o PDF no padrão dos
 * documentos do CADEX (`gerarPdfFichaEmpresa`), nunca a impressão do navegador.
 */
export default function Ficha() {
  const { id = '' } = useParams();
  const { podeEditar, servidor, session } = useAuth();
  const [d, setD] = useState<DadosFicha | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [secoes, setSecoes] = useState<SecaoFicha[]>(SECOES_FICHA.filter((s) => podeEditar || !s.soGestor).map((s) => s.chave));
  const [gerando, setGerando] = useState(false);
  const [erroPdf, setErroPdf] = useState<unknown>(null);

  useEffect(() => {
    // O CISP não tem acesso a documentos: nem pede.
    Promise.all([
      buscarEmpresa(id), listarEmpresas(), listarVinculos(), listarHistorico(id),
      listarDaEmpresa('responsaveis_tecnicos', id),
      podeEditar ? listarTiposDocumento() : Promise.resolve([]),
      podeEditar ? listarDocumentos(id) : Promise.resolve([]),
      listarOrgaos(),
    ])
      .then(([empresa, todas, vinculos, historico, rt, tipos, docs, orgaos]) => setD({
        empresa, todas, vinculos, historico, orgaos,
        rt: rt.filter((r) => r.ativo), tipos: tiposDaEmpresa(tipos, empresa), docs,
      }))
      .catch(setError);
  }, [id, podeEditar]);

  const hoje = hojeISO();
  const conteudo = useMemo(() => (d ? montarFicha(d, secoes, hoje, podeEditar) : null), [d, secoes, hoje, podeEditar]);

  if (error) return <div className="p-6"><ErrorNote error={error} /></div>;
  if (!d || !conteudo) return <Spinner />;

  const emitidoPor = servidor?.nome ?? session?.user.email ?? 'servidor';
  const baixar = async () => {
    setErroPdf(null); setGerando(true);
    try {
      const agora = new Date().toISOString();
      const bytes = await gerarPdfFichaEmpresa(conteudo, agora, emitidoPor, await lerBrasao());
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `cadex-ficha-${conteudo.codigo.toLowerCase()}-${agora.slice(0, 10)}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { setErroPdf(e); } finally { setGerando(false); }
  };

  return (
    <main id="conteudo" tabIndex={-1} className="min-h-screen bg-tinta-100">
      {/* A tela não se imprime: o arquivo é o PDF no padrão. */}
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #ficha-sem-impressao, #ficha-sem-impressao * { visibility: visible; }
          #ficha-sem-impressao { display: block !important; position: absolute; inset: 0; padding: 2rem; }
        }
      `}</style>
      <p id="ficha-sem-impressao" className="hidden">
        Esta tela não se imprime. Use "Baixar PDF" para a ficha no padrão dos documentos do CADEX.
      </p>

      <div className="border-b border-tinta-200 bg-white">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 text-sm">
          <Link to={`/empresas/${d.empresa.id}`} className="text-marca-700 hover:underline">← Voltar</Link>
          <span className="font-medium text-tinta-700">Incluir:</span>
          {SECOES_FICHA.filter((s) => podeEditar || !s.soGestor).map((s) => (
            <label key={s.chave} className="flex items-center gap-1.5 text-tinta-700">
              <input type="checkbox" checked={secoes.includes(s.chave)}
                     onChange={(ev) => setSecoes((l) => ev.target.checked
                       ? SECOES_FICHA.map((x) => x.chave).filter((k) => k === s.chave || l.includes(k))
                       : l.filter((x) => x !== s.chave))} />
              {s.rotulo}
            </label>
          ))}
          <Button className="ml-auto" disabled={gerando} onClick={() => void baixar()}>
            {gerando ? 'Gerando PDF…' : 'Baixar PDF'}
          </Button>
        </div>
        {erroPdf != null && <div className="mx-auto max-w-4xl px-4 pb-3"><ErrorNote error={erroPdf} /></div>}
      </div>

      <article aria-label="Ficha da empresa" className="mx-auto my-6 max-w-4xl bg-white p-8 text-sm text-tinta-800">
        <header className="border-b border-tinta-200 pb-4 text-center">
          <p className="text-sm font-bold text-tinta-900">PREFEITURA MUNICIPAL DE NITERÓI</p>
          <p className="text-xs text-tinta-600">SECRETARIA DE CONSERVAÇÃO E SERVIÇOS PÚBLICOS</p>
          <p className="text-xs font-semibold text-marca-700">FISCALIZAÇÃO DE SERVIÇOS CONCEDIDOS</p>
          <p className="mt-3 bg-marca-700 py-1.5 text-sm font-bold tracking-wide text-white">FICHA DA EMPRESA</p>
        </header>

        <div className="mt-5 flex items-start gap-5">
          <div className="flex-1">
            <h1 className="text-xl font-semibold">{caixaNome(conteudo.razaoSocial)}</h1>
            {conteudo.nomeFantasia && <div className="text-tinta-600">{caixaNome(conteudo.nomeFantasia)}</div>}
            <div className="tabular mt-1 font-semibold text-tinta-700">{conteudo.codigo}</div>
          </div>
          <div className="text-right">
            <div className="text-xs text-tinta-500">Situação</div>
            <div className="text-base font-bold">{conteudo.situacao}</div>
          </div>
        </div>

        {conteudo.blocos.map((b) => <Bloco key={b.titulo} bloco={b} />)}

        <footer className="mt-8 border-t border-tinta-200 pt-3 text-xs text-tinta-500">
          Uso interno da SECONSER. Contém dados pessoais (LGPD): não divulgar. Não é certidão nem ato oficial.
        </footer>
      </article>
    </main>
  );
}

function Bloco({ bloco }: { bloco: BlocoFicha }) {
  const t = bloco.tabela;
  return (
    <section className="mt-6">
      <h2 className="mb-2 border-b border-tinta-200 pb-1 text-sm font-semibold text-tinta-900">{bloco.titulo}</h2>
      {bloco.campos.length > 0 && (
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
          {bloco.campos.map(([k, v]) => (
            <div key={k}>
              <dt className="text-xs text-tinta-500">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {t && (t.linhas.length === 0 ? <p className="mt-2 text-tinta-500">{t.vazio}</p> : (
        <table className="mt-2 w-full text-left text-xs">
          <caption className="sr-only">{t.rotulo}</caption>
          <thead className="text-tinta-500">
            <tr>{t.cabecalho.map((c) => <th key={c} className="border-b border-tinta-200 py-1 pr-3 font-medium">{c}</th>)}</tr>
          </thead>
          <tbody>
            {t.linhas.map((l, i) => (
              <tr key={i}>
                {l.map((c, j) => <td key={j} className="border-b border-tinta-100 py-1 pr-3 align-top">{c}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      ))}
    </section>
  );
}
