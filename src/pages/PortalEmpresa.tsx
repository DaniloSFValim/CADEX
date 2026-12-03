import { useEffect, useMemo, useState, type ComponentProps } from 'react';
import ComunicacaoServico from '../components/ComunicacaoServico';
import { Aviso } from '../components/Aviso';
import { Indicadores } from '../components/Indicadores';
import { PublicIcon } from '../components/PublicIcon';
import { SecaoFormulario } from '../components/SecaoFormulario';
import { Empty, ErrorNote, Spinner } from '../components/ui';
import { dataBR } from '../components/Situacao';
import { useAuth } from '../lib/auth';
import { formatCnpj } from '../lib/cnpj';
import { hojeISO } from '../lib/empresas';
import { SITUACAO_LICENCA_LABEL, type SituacaoLicenca } from '../lib/licencas';
import { buscarMinhaEmpresa, listarLicencasDaEmpresa, venceEmBreve, type CadastroEmpresa, type LicencaEmpresa } from '../lib/portalEmpresa';

const PAPEL_EMPRESA = { representante: 'Representante', operador: 'Operador' } as const;

type Icone = ComponentProps<typeof PublicIcon>['name'];
/** Menu lateral: cada item leva a uma seção da página (o portal é uma página só). */
const MENU: { id: string; rotulo: string; icone: Icone }[] = [
  { id: 'visao-geral', rotulo: 'Visão geral', icone: 'home' },
  { id: 'comunicacoes', rotulo: 'Comunicações ao CISP', icone: 'megaphone' },
  { id: 'licencas', rotulo: 'Licenças', icone: 'file' },
  { id: 'cadastro', rotulo: 'Cadastro', icone: 'company' },
];

const TOM_LICENCA: Record<string, string> = {
  deferida: 'bg-alta/10 text-alta ring-alta/25', em_analise: 'bg-atencao/10 text-atencao ring-atencao/25',
  indeferida: 'bg-baixa/10 text-baixa ring-baixa/25', cancelada: 'bg-tinta-100 text-tinta-600 ring-tinta-200',
};


/**
 * Portal das empresas: casca com menu lateral, visão geral com indicadores, comunicação de serviço
 * ao CISP (153), licenças em que a empresa executa ou contrata e o cadastro (só leitura).
 */
export default function PortalEmpresa() {
  const { empresa, signOut } = useAuth();
  const [cadastro, setCadastro] = useState<CadastroEmpresa | null>(null);
  const [licencas, setLicencas] = useState<LicencaEmpresa[] | null>(null);
  const [erro, setErro] = useState<unknown>(null);
  const [recolhido, setRecolhido] = useState(false);
  const [gaveta, setGaveta] = useState(false);

  useEffect(() => {
    if (!empresa) return;
    Promise.all([buscarMinhaEmpresa(), listarLicencasDaEmpresa()])
      .then(([e, l]) => { setCadastro(e); setLicencas(l); })
      .catch(setErro);
  }, [empresa]);

  const indicadores = useMemo(() => {
    const l = licencas ?? [];
    const hoje = hojeISO();
    return [
      { icone: 'file' as const, rotulo: 'Licenças da empresa', valor: l.length },
      { icone: 'check' as const, rotulo: 'Deferidas', valor: l.filter((x) => x.situacao === 'deferida').length, tom: 'alta' as const },
      { icone: 'clock' as const, rotulo: 'Em análise', valor: l.filter((x) => x.situacao === 'em_analise').length, tom: 'atencao' as const },
      { icone: 'calendar' as const, rotulo: 'Vencem em 30 dias', valor: l.filter((x) => venceEmBreve(x, hoje)).length, tom: 'baixa' as const },
    ];
  }, [licencas]);

  if (!empresa) return null;

  const menu = (compacto: boolean) => (
    <nav aria-label="Portal das empresas" className="flex-1 space-y-1 px-3 py-4">
      {MENU.map((m) => (
        <a key={m.id} href={`#${m.id}`} onClick={() => setGaveta(false)} title={compacto ? m.rotulo : undefined}
           className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-tinta-700 transition-colors hover:bg-marca-50 hover:text-marca-700 ${compacto ? 'justify-center' : ''}`}>
          <PublicIcon name={m.icone} className="flex-none" />
          <span className={compacto ? 'sr-only' : ''}>{m.rotulo}</span>
        </a>
      ))}
    </nav>
  );
  const rodapeMenu = (compacto: boolean) => (
    <div className="border-t border-tinta-200 p-3">
      <div className={`flex items-center gap-3 px-2 py-2 ${compacto ? 'justify-center' : ''}`}>
        <span className="grid h-8 w-8 flex-none place-items-center rounded-full bg-marca-50 text-marca-700"><PublicIcon name="user" width={16} height={16} /></span>
        {!compacto && <span className="min-w-0 text-xs text-tinta-500">{PAPEL_EMPRESA[empresa.papel]}</span>}
      </div>
      <button type="button" onClick={() => void signOut()} title={compacto ? 'Sair' : undefined}
              className={`mt-1 flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-tinta-700 hover:bg-baixa/10 hover:text-baixa ${compacto ? 'justify-center' : ''}`}>
        <PublicIcon name="logout" className="flex-none" /><span className={compacto ? 'sr-only' : ''}>Sair</span>
      </button>
    </div>
  );
  const marca = (compacto: boolean) => (
    <div className={`flex items-center gap-2.5 border-b border-tinta-200 px-4 py-3 ${compacto ? 'justify-center px-2' : ''}`}>
      <img src="/brasao-niteroi.png" alt="Brasão de Niterói" width={260} height={322} className="h-9 w-auto shrink-0" />
      {!compacto && <div className="min-w-0 leading-tight"><p className="font-display text-sm font-bold text-tinta-900">CADEX NITERÓI</p><p className="text-xs text-tinta-500">Portal das empresas</p></div>}
    </div>
  );

  return (
    <div className="flex min-h-svh bg-tinta-50">
      {/* Menu lateral fixo no computador, recolhível para só ícones. */}
      <aside className={`sticky top-0 hidden h-svh flex-none flex-col border-r border-tinta-200 bg-white transition-[width] lg:flex ${recolhido ? 'w-16' : 'w-60'}`}>
        {marca(recolhido)}
        {menu(recolhido)}
        {rodapeMenu(recolhido)}
      </aside>

      {/* Gaveta no celular. */}
      {gaveta && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button type="button" aria-label="Fechar menu" className="absolute inset-0 bg-tinta-900/40" onClick={() => setGaveta(false)} />
          <aside className="relative flex h-full w-64 flex-col bg-white shadow-xl">
            {marca(false)}
            {menu(false)}
            {rodapeMenu(false)}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-tinta-200 bg-white/95 px-4 backdrop-blur">
          <button type="button" className="rounded-md p-2 text-tinta-700 hover:bg-tinta-100 lg:hidden" aria-label="Abrir menu" onClick={() => setGaveta(true)}>
            <PublicIcon name="menu" />
          </button>
          <button type="button" className="hidden rounded-md p-2 text-tinta-700 hover:bg-tinta-100 lg:inline-flex" aria-label={recolhido ? 'Expandir menu' : 'Recolher menu'} aria-pressed={recolhido} onClick={() => setRecolhido((v) => !v)}>
            <PublicIcon name="sidebar" />
          </button>
          <span className="truncate text-sm font-medium text-tinta-700">{cadastro?.razao_social ?? 'Portal das empresas'}</span>
        </header>

        <main id="conteudo" tabIndex={-1} className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 py-8 lg:px-8">
          <div id="visao-geral" className="scroll-mt-20">
            <p className="text-sm font-medium text-tinta-500">Portal das empresas · {PAPEL_EMPRESA[empresa.papel]}</p>
            <h1 className="mt-1 font-display text-2xl font-bold text-tinta-900 sm:text-3xl">{cadastro?.razao_social ?? 'Carregando…'}</h1>
          </div>

          <ErrorNote error={erro} />
          {!cadastro || !licencas ? (erro ? null : <Spinner />) : (
            <>
              {!cadastro.ativa && (
                <Aviso tom="erro" titulo="Cadastro desativado">Procure a SECONSER para regularizar o cadastro antes de registrar serviços.</Aviso>
              )}
              <Indicadores itens={indicadores} colunas={4} />

              <div id="comunicacoes" className="scroll-mt-20">
                <ComunicacaoServico empresa={cadastro} podeEditar emLote />
              </div>

              <SecaoFormulario id="licencas" icone="file" titulo="Licenças da empresa" descricao="Licenças em que a empresa executa ou contrata. Só leitura.">
                {licencas.length === 0 ? <Empty>Nenhuma licença em que a empresa execute ou contrate.</Empty> : (
                  <ul className="grid gap-3 sm:grid-cols-2">
                    {licencas.map((l) => (
                      <li key={l.id} className="rounded-lg border border-tinta-200 p-4 transition-shadow hover:shadow-md">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <span className="font-semibold text-tinta-900">Licença {l.numero ?? 'sem número'}</span>
                          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${TOM_LICENCA[l.situacao] ?? TOM_LICENCA.cancelada}`}>
                            {SITUACAO_LICENCA_LABEL[l.situacao as SituacaoLicenca] ?? l.situacao}
                          </span>
                        </div>
                        <p className="mt-1 text-sm text-tinta-700">{l.escopo}</p>
                        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-tinta-100 pt-3 text-xs text-tinta-500">
                          <span>{l.executa ? 'Executa' : ''}{l.executa && l.contrata ? ' · ' : ''}{l.contrata ? 'Contrata' : ''}</span>
                          {(l.inicio_previsto || l.fim_previsto) && (
                            <span className="inline-flex items-center gap-1"><PublicIcon name="calendar" width={13} height={13} />
                              {l.inicio_previsto ? dataBR(l.inicio_previsto) : '—'}{l.fim_previsto && ` a ${dataBR(l.fim_previsto)}`}
                            </span>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </SecaoFormulario>

              <SecaoFormulario id="cadastro" icone="company" titulo="Cadastro" descricao="Dados da empresa no CADEX.">
                <dl className="grid gap-4 text-sm sm:grid-cols-3">
                  <div><dt className="text-tinta-500">Número de cadastro</dt><dd className="tabular font-semibold text-tinta-900">{cadastro.codigo_cadex}</dd></div>
                  <div><dt className="text-tinta-500">CNPJ</dt><dd className="tabular text-tinta-900">{formatCnpj(cadastro.cnpj)}</dd></div>
                  <div><dt className="text-tinta-500">Situação</dt><dd className="text-tinta-900">{cadastro.ativa ? 'Ativa' : 'Desativada'}</dd></div>
                </dl>
                <div className="mt-4"><Aviso>Alterações no cadastro são feitas pela SECONSER.</Aviso></div>
              </SecaoFormulario>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
