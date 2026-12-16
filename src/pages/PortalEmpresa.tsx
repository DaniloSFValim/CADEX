import { useEffect, useMemo, useState, type ComponentProps } from 'react';
import ComunicacaoServico from '../components/ComunicacaoServico';
import ProgramacaoServicos from '../components/programacao/ProgramacaoServicos';
import { Aviso } from '../components/Aviso';
import { Indicadores } from '../components/Indicadores';
import { PublicIcon } from '../components/PublicIcon';
import { BotaoSair, CascaLateral } from '../components/CascaLateral';
import { SecaoFormulario } from '../components/SecaoFormulario';
import { FormTrocarSenha } from '../components/FormTrocarSenha';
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
const MENU: { id: string; rotulo: string; icone: Icone; telecom?: boolean }[] = [
  { id: 'visao-geral', rotulo: 'Visão geral', icone: 'home' },
  { id: 'programacao', rotulo: 'Programação semanal', icone: 'calendar', telecom: true },
  { id: 'comunicacoes', rotulo: 'Serviços e emergências', icone: 'megaphone' },
  { id: 'licencas', rotulo: 'Licenças', icone: 'file' },
  { id: 'cadastro', rotulo: 'Cadastro', icone: 'company' },
  { id: 'conta', rotulo: 'Minha conta', icone: 'user' },
];

const TOM_LICENCA: Record<string, string> = {
  deferida: 'bg-alta-suave text-alta ring-alta/25', em_analise: 'bg-atencao-suave text-atencao ring-atencao/25',
  indeferida: 'bg-baixa-suave text-baixa ring-baixa/25', cancelada: 'bg-tinta-100 text-tinta-600 ring-tinta-200',
};


/**
 * Portal das empresas: casca com menu lateral, visão geral com indicadores, programação semanal
 * (telecom), serviços programados e emergências (estas, comunicadas antes ao CISP pelo 153), licenças em que a empresa executa ou contrata e o cadastro (só leitura).
 */
export default function PortalEmpresa() {
  const { empresa, session, signOut } = useAuth();
  const [cadastro, setCadastro] = useState<CadastroEmpresa | null>(null);
  const [licencas, setLicencas] = useState<LicencaEmpresa[] | null>(null);
  const [erro, setErro] = useState<unknown>(null);
  // Programação e comunicações avulsas leem as mesmas comunicações: a mudança numa recarrega a outra.
  const [versaoProgramacao, setVersaoProgramacao] = useState(0);
  const [versaoComunicacoes, setVersaoComunicacoes] = useState(0);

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
      { rotulo: 'Licenças da empresa', valor: l.length },
      { rotulo: 'Deferidas', valor: l.filter((x) => x.situacao === 'deferida').length, tom: 'alta' as const },
      { rotulo: 'Em análise', valor: l.filter((x) => x.situacao === 'em_analise').length, tom: 'atencao' as const },
      { rotulo: 'Vencem em 30 dias', valor: l.filter((x) => venceEmBreve(x, hoje)).length, tom: 'baixa' as const },
    ];
  }, [licencas]);

  if (!empresa) return null;
  // A programação semanal é só para empresas de telecom.
  const telecom = !!cadastro?.setores.includes('telecom');

  return (
    <CascaLateral subtitulo="Portal das empresas" rotuloMenu="Portal das empresas"
      itens={MENU.filter((m) => !m.telecom || telecom).map((m) => ({ rotulo: m.rotulo, icone: m.icone, ancora: m.id }))}
      papel={PAPEL_EMPRESA[empresa.papel]} titulo={cadastro?.razao_social ?? 'Portal das empresas'}
      acoesRodape={(compacto) => <BotaoSair compacto={compacto} onSair={() => void signOut()} />}>
        <div className="mx-auto max-w-5xl space-y-6">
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

              {telecom && cadastro.ativa && (
                <ProgramacaoServicos empresa={cadastro} versao={versaoProgramacao}
                  onAlterado={() => setVersaoComunicacoes((v) => v + 1)} />
              )}

              <div id="comunicacoes" className="scroll-mt-20">
                <ComunicacaoServico empresa={cadastro} podeEditar emLote programacaoSemanal={telecom}
                  versao={versaoComunicacoes} onAlterado={() => setVersaoProgramacao((v) => v + 1)} />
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

          <SecaoFormulario id="conta" icone="user" titulo="Minha conta"
            descricao={<>Conta pessoal de <span className="break-all">{session?.user.email}</span>. Não compartilhe a senha: cada pessoa da empresa pede o próprio acesso.</>}>
            <FormTrocarSenha />
          </SecaoFormulario>
        </div>
    </CascaLateral>
  );
}
