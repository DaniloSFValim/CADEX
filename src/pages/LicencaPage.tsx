import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Badge, ErrorNote, Spinner, Titulo, botaoLink } from '../components/ui';
import { SuspensaoECorrecoes } from '../components/SuspensaoECorrecoes';
import { RegistroAnterior } from '../components/RegistroAnterior';
import { DocumentoLicenca } from '../components/DocumentoLicenca';
import { dataBR } from '../components/Situacao';
import { LinkSei } from '../components/LinkSei';
import { useAuth } from '../lib/auth';
import { SETOR_LABEL, hojeISO, listarEmpresas, listarVinculos, type Empresa, type Vinculo } from '../lib/empresas';
import { ESTADO_LICENCA_LABEL, TOM_ESTADO_LICENCA, buscarLicenca, definirEmitidaEmSistemaAnterior, estadoLicenca, type LicencaComTrechos } from '../lib/licencas';
import { listarOrgaos, type Orgao } from '../lib/orgaos';
import { listarTipos, type TipoIntervencao as TipoDeObra } from '../lib/tiposIntervencao';
import { Conflitos } from '../components/licenca/Conflitos';
import { Validade } from '../components/licenca/Validade';
import { Placa } from '../components/licenca/Placa';
import { LicencaForm } from '../components/licenca/LicencaForm';

export default function LicencaPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const registroAnterior = !id && params.get('anterior') === '1';
  const navigate = useNavigate();
  const { podeLicenciar } = useAuth();
  // /obras/:id/editar abre o formulário; a ficha (/obras/:id) é só consulta.
  const modoEdicao = useLocation().pathname.endsWith('/editar');
  const [licenca, setLicenca] = useState<LicencaComTrechos | null>(null);
  const [empresas, setEmpresas] = useState<Empresa[] | null>(null);
  const [vinculos, setVinculos] = useState<Vinculo[]>([]);
  const [orgaos, setOrgaos] = useState<Orgao[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [tiposCatalogo, setTiposCatalogo] = useState<TipoDeObra[]>([]);

  useEffect(() => {
    setLicenca(null);
    Promise.all([id ? buscarLicenca(id) : Promise.resolve(null), listarEmpresas(), listarVinculos(), listarOrgaos(), listarTipos()])
      .then(([l, e, v, o, t]) => { setLicenca(l); setEmpresas(e); setVinculos(v); setOrgaos(o); setTiposCatalogo(t); })
      .catch(setError);
  }, [id]);

  // Perfil de consulta (CISP) não cria licença: sem formulário de licença nova.
  if (!id && !podeLicenciar) return <ErrorNote error="Seu perfil é só de consulta." />;
  if (error && !empresas) return <ErrorNote error={error} />;
  if (!empresas || (id && !licenca)) return <Spinner />;
  // Quem não pode licenciar não tem a tela de edição: vai para a ficha.
  if (id && modoEdicao && !podeLicenciar) return <Navigate to={`/obras/${id}`} replace />;

  const hoje = hojeISO();
  const estado = licenca ? estadoLicenca(licenca, hoje) : null;
  // Mesmas condições das seções abaixo: a barra só aponta para o que existe nesta licença.
  const mostraPlaca = Boolean(licenca && licenca.situacao === 'deferida' && !licenca.excluida_em && !licenca.concluida_em && !licenca.emitida_em_sistema_anterior);
  const mostraDocumento = Boolean(licenca && !licenca.excluida_em && !licenca.emitida_em_sistema_anterior);
  const mostraValidade = Boolean(licenca && licenca.situacao === 'deferida' && !licenca.excluida_em);
  const mostraSuspensao = Boolean(licenca && !licenca.excluida_em);

  return (
    <>
      <Titulo
        trilha={<><Link to="/obras" className="hover:underline">Obras</Link> / {licenca ? licenca.processo_sei : 'nova'}</>}
        titulo={licenca ? (licenca.numero ? `Licença ${licenca.numero}` : 'Pedido de licença') : registroAnterior ? 'Registrar licença já emitida' : 'Criar licença nova'}
        descricao={licenca
          ? <span className="inline-flex flex-wrap items-center gap-2">
              <Badge tom={TOM_ESTADO_LICENCA[estado!]}>{ESTADO_LICENCA_LABEL[estado!]}</Badge>
              <Badge>{SETOR_LABEL[licenca.setor]}</Badge>
              {licenca.setor === 'telecom' && licenca.anterior_resolucao && <Badge>Anterior à Resolução</Badge>}
              <span>Processo <LinkSei numero={licenca.processo_sei} />, protocolado em {dataBR(licenca.protocolo_data)}.</span>
            </span>
          : 'Lance os dados do processo: executora habilitada no setor, trechos da obra e a situação (em execução ou concluída).'}
      />
      {licenca?.excluida_em && (
        <p role="status" className="mb-6 rounded-sm border-l-4 border-baixa bg-baixa/6 px-3 py-2 text-sm text-tinta-800">
          Esta licença está na lixeira (excluída em {dataBR(licenca.excluida_em.slice(0, 10))}
          {licenca.excluida_motivo && `: ${licenca.excluida_motivo}`}). Não aparece nas listas, no mapa nem na consulta pública.{' '}
          <Link to="/admin/licencas" className="font-semibold underline">Ir para a lixeira</Link>
        </p>
      )}
      {licenca && !licenca.excluida_em && (
        <nav aria-label="Ações desta licença" className="-mt-2 mb-6 flex flex-wrap gap-2">
          {mostraPlaca && <Link to={`/obras/${licenca.id}/placa`} className={botaoLink.primary}>Imprimir placa</Link>}
          {mostraDocumento && <a href="#documento" className={botaoLink.secondary}>Prévia e PDF</a>}
          {mostraValidade && <a href="#validade" className={botaoLink.secondary}>Prorrogar</a>}
          {mostraSuspensao && <a href="#suspensao" className={botaoLink.secondary}>Suspender ou pedir correção</a>}
          <a href="#conflitos" className={botaoLink.secondary}>Conflitos</a>
        </nav>
      )}
      {/* Obra já concluída não precisa de placa nem de QR Code. */}
      {mostraPlaca && <Placa licenca={licenca!} />}
      {mostraDocumento && (
        <div id="documento" className="scroll-mt-6">
          <DocumentoLicenca licenca={licenca!} empresas={empresas ?? []} orgaos={orgaos} tipos={tiposCatalogo} />
        </div>
      )}
      {licenca && !licenca.excluida_em && (
        <RegistroAnterior licenca={licenca} onMudou={async () => setLicenca(await buscarLicenca(licenca.id))} />
      )}
      {mostraValidade && (
        <div id="validade" className="scroll-mt-6">
          <Validade licenca={licenca!} hoje={hoje} onProrrogada={async () => setLicenca(await buscarLicenca(licenca!.id))} />
        </div>
      )}
      {mostraSuspensao && (
        <div id="suspensao" className="scroll-mt-6">
          <SuspensaoECorrecoes licenca={licenca!} hoje={hoje} onMudou={async () => setLicenca(await buscarLicenca(licenca!.id))} />
        </div>
      )}
      {licenca && (
        <div id="conflitos" className="scroll-mt-6">
          <Conflitos key={licenca.atualizado_em} licencaId={licenca.id} />
        </div>
      )}
      <LicencaForm
        key={licenca?.id ?? 'nova'}
        licenca={licenca}
        tipos={tiposCatalogo}
        empresas={empresas}
        vinculos={vinculos}
        orgaos={orgaos}
        somenteLeitura={!podeLicenciar || Boolean(licenca?.excluida_em)}
        abrirEditando={modoEdicao || !licenca}
        registroAnterior={registroAnterior}
        onSalvo={async (novoId) => {
          if (!licenca) {
            // Registro de licença já emitida: já nasce marcada, sem PDF nem QR Code.
            if (registroAnterior) await definirEmitidaEmSistemaAnterior(novoId, true);
            navigate(`/obras/${novoId}`, { replace: true });
          } else navigate(`/obras/${novoId}`);
        }}
      />
    </>
  );
}
