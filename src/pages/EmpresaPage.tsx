import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Card, ErrorNote, Spinner, Titulo } from '../components/ui';
import { useAuth } from '../lib/auth';
import { formatCnpj } from '../lib/cnpj';
import { buscarEmpresa, criarEmpresa, listarEmpresas, salvarEmpresa, type Empresa, type EmpresaInput } from '../lib/empresas';
import { listarLicencas, type LicencaComTrechos } from '../lib/licencas';
import { Inscricao } from './Inscricao';
import { LicencasDaEmpresa, PanoramaEmpresa } from './Licencas';
import { Operacional } from './Operacional';
import { DossieEmpresa } from '../components/empresa/DossieEmpresa';
import { EmpresaForm } from '../components/empresa/EmpresaForm';
import { LogoEmpresa } from '../components/empresa/LogoEmpresa';
import { Vinculos } from '../components/empresa/Vinculos';
import { Documentos } from '../components/empresa/DocumentosEmpresa';
import { RelatorioExecucao } from '../components/empresa/RelatorioExecucao';

const VAZIA: EmpresaInput = {
  cnpj: '', razao_social: '', nome_fantasia: '', tipo: 'operadora', setores: ['telecom'],
  email: '', telefone: '', cep: '', logradouro: '', numero: '', complemento: '',
  bairro: '', cidade: 'Niterói', uf: 'RJ', representante: '', observacoes: '', executa_obras: false,
};

const paraInput = (e: Empresa): EmpresaInput => ({
  cnpj: formatCnpj(e.cnpj), razao_social: e.razao_social, nome_fantasia: e.nome_fantasia ?? '',
  tipo: e.tipo, setores: e.setores, email: e.email, telefone: e.telefone ?? '',
  cep: e.cep ?? '', logradouro: e.logradouro ?? '', numero: e.numero ?? '',
  complemento: e.complemento ?? '', bairro: e.bairro ?? '', cidade: e.cidade ?? '',
  uf: e.uf ?? '', representante: e.representante ?? '', observacoes: e.observacoes ?? '',
  executa_obras: e.executa_obras,
});

export default function EmpresaPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { podeEditar } = useAuth();
  const [empresa, setEmpresa] = useState<Empresa | null>(null);
  const [todas, setTodas] = useState<Empresa[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true); setError(null);
    Promise.all([id ? buscarEmpresa(id) : Promise.resolve(null), listarEmpresas()])
      .then(([e, lista]) => { setEmpresa(e); setTodas(lista); })
      .catch(setError)
      .finally(() => setLoading(false));
  }, [id]);

  const [licencas, setLicencas] = useState<LicencaComTrechos[] | null>(null);
  const [licErro, setLicErro] = useState<unknown>(null);
  useEffect(() => {
    if (!id) { setLicencas(null); setLicErro(null); return; }
    setLicencas(null); setLicErro(null);
    listarLicencas(id).then(setLicencas).catch(setLicErro);
  }, [id]);

  if (loading) return <Spinner />;
  if (id && !empresa) return <ErrorNote error={error ?? 'Empresa não encontrada.'} />;
  if (!id && !podeEditar) return <ErrorNote error="Seu perfil é só de consulta." />;

  const recarregar = async () => { if (empresa) setEmpresa(await buscarEmpresa(empresa.id)); };

  return (
    <div className="space-y-6">
      {empresa ? (
        <DossieEmpresa empresa={empresa} />
      ) : (
        <Titulo
          trilha={<><Link to="/empresas" className="hover:text-marca-700 hover:underline">Empresas</Link> / Nova</>}
          titulo="Nova empresa"
        />
      )}

      {empresa && licencas && <PanoramaEmpresa empresa={empresa} licencas={licencas} />}

      <Card title="Dados da empresa">
        <EmpresaForm
          key={empresa?.id ?? 'nova'}
          inicial={empresa ? paraInput(empresa) : VAZIA}
          editando={Boolean(empresa)}
          somenteLeitura={!podeEditar}
          empresas={todas}
          onSubmit={async (input, contratantes) => {
            if (empresa) {
              await salvarEmpresa(empresa.id, input, empresa.atualizado_em);
              setEmpresa(await buscarEmpresa(empresa.id));
            } else {
              const novo = await criarEmpresa(input, contratantes);
              navigate(`/empresas/${novo}`, { replace: true });
            }
          }}
        />
        {empresa && (
          <div className="mt-6 border-t border-tinta-100 pt-5">
            <LogoEmpresa empresa={empresa} podeEditar={podeEditar}
                         onChanged={async () => setEmpresa(await buscarEmpresa(empresa.id))} />
          </div>
        )}
      </Card>

      {empresa && <Inscricao empresa={empresa} podeEditar={podeEditar} onSalvo={recarregar} />}

      {empresa && <Vinculos empresa={empresa} todas={todas} podeEditar={podeEditar} />}

      {empresa && <Operacional empresa={empresa} podeEditar={podeEditar} />}

      {empresa && <LicencasDaEmpresa licencas={licencas} error={licErro} todas={todas} />}

      {empresa && licencas && <RelatorioExecucao empresa={empresa} licencas={licencas} todas={todas} />}

      {/* Documentos têm dados pessoais de sócios e procuradores: só a SECONSER vê. */}
      {empresa && podeEditar && <Documentos empresa={empresa} />}
      {!empresa && (
        <p className="text-sm text-tinta-500">
          Salve os dados para registrar inscrição, vínculos e documentos.
        </p>
      )}
    </div>
  );
}
