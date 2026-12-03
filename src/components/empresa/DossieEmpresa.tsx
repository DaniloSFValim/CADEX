import { dataBR } from './datas';
import { Link } from 'react-router-dom';
import { LinkSei } from '../LinkSei';
import { useAuth } from '../../lib/auth';
import { formatCnpj } from '../../lib/cnpj';
import { TIPO_LABEL, descricaoEmpresa, urlLogo, hojeISO, nomeEmpresa, situacaoEfetiva, SITUACAO_LABEL, type Empresa, type SituacaoEfetiva } from '../../lib/empresas';

/** Cor do ponto do selo de situação, legível sobre a faixa escura. */
function corSelo(s: SituacaoEfetiva): string {
  if (s === 'apta' || s === 'deferida') return '#51d49a';
  if (s === 'em_saneamento') return '#f0b24a';
  if (s === 'em_analise') return '#bcdadd';
  return '#f08a7a'; // inapta, vencida
}

/** Iniciais para o selo quando a empresa não tem logo. */
function iniciais(e: Empresa): string {
  const base = (e.nome_fantasia?.trim() || e.razao_social).replace(/\b(S\.?A\.?|LTDA\.?|ME|EIRELI)\b/gi, '').trim();
  const ps = base.split(/\s+/).filter(Boolean);
  const ini = ((ps[0]?.[0] ?? '') + (ps[1]?.[0] ?? '')).toUpperCase();
  return ini || base.slice(0, 2).toUpperCase();
}

function Idc({ rotulo, valor, mono }: { rotulo: string; valor: string; mono?: boolean }) {
  return (
    <div className="border-t border-white/10 px-6 py-3.5 first:border-t-0 sm:border-l sm:border-t-0 sm:first:border-l-0">
      <dt className="text-xs text-marca-100/70">{rotulo}</dt>
      <dd className={`mt-0.5 font-semibold text-white ${mono ? 'font-mono' : ''}`}>{valor}</dd>
    </div>
  );
}

/** Cabeçalho-dossiê da empresa: identidade e documentos numa faixa institucional. */
export function DossieEmpresa({ empresa }: { empresa: Empresa }) {
  const { podeEditar } = useAuth();
  const s = situacaoEfetiva(empresa, hojeISO());
  return (
    <div>
      <div className="mb-3 text-sm text-tinta-400">
        <Link to="/empresas" className="hover:text-marca-700 hover:underline">Empresas</Link> / {empresa.codigo_cadex}
      </div>
      <section className="overflow-hidden rounded-2xl bg-marca-900 text-white">
        <div className="flex flex-wrap items-start gap-5 p-6">
          {empresa.logo_arquivo ? (
            <img src={urlLogo(empresa.logo_arquivo)} alt=""
                 className="h-16 w-16 flex-none rounded-xl bg-white object-contain p-1.5" />
          ) : (
            <div className="grid h-16 w-16 flex-none place-items-center rounded-xl bg-white font-display text-xl font-bold text-marca-900">
              {iniciais(empresa)}
            </div>
          )}
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold tracking-[-0.01em] text-white sm:text-3xl">{nomeEmpresa(empresa)}</h1>
            <p className="mt-1 text-sm text-marca-100/80">{descricaoEmpresa(empresa)}</p>
            {empresa.processo_numero && <div className="mt-2 text-sm">Processo <LinkSei numero={empresa.processo_numero} /></div>}
            <span className="mt-3 inline-flex items-center gap-2 rounded-full bg-white/12 px-3 py-1 text-sm font-semibold text-white">
              <span className="h-2 w-2 rounded-full" style={{ background: corSelo(s) }} aria-hidden />
              {SITUACAO_LABEL[s]}
            </span>
          </div>
          <div className="ml-auto">
            <Link to={`/empresas/${empresa.id}/ficha`}
                  className="inline-flex items-center rounded-lg border border-white/20 bg-white/10 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-white/20">
              Imprimir ficha
            </Link>
            {podeEditar && (
              <Link to={`/empresas/${empresa.id}/documentos`}
                    className="ml-2 inline-flex items-center rounded-lg border border-white/20 bg-white/10 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-white/20">
                Documentos oficiais
              </Link>
            )}
          </div>
        </div>
        <dl className="grid grid-cols-2 border-t border-white/15 sm:grid-cols-4">
          <Idc rotulo="Código CADEX" valor={empresa.codigo_cadex} mono />
          <Idc rotulo="CNPJ" valor={formatCnpj(empresa.cnpj)} mono />
          <Idc rotulo="Tipo" valor={TIPO_LABEL[empresa.tipo]} />
          <Idc rotulo="Válida até" valor={empresa.validade_ate ? dataBR(empresa.validade_ate) : '—'} mono />
        </dl>
      </section>
    </div>
  );
}
