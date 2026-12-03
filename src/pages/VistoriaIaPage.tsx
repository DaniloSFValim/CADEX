import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Aviso } from '../components/Aviso';
import { Button, ErrorNote, Spinner, Titulo } from '../components/ui';
import { FormVistoria } from '../components/vistoria/FormVistoria';
import { RelatorioVistoria } from '../components/vistoria/RelatorioVistoria';
import { useAuth } from '../lib/auth';
import { buscarLicenca, type LicencaComTrechos } from '../lib/licencas';
import { listarVistorias, type VistoriaIa } from '../lib/vistoriaIa';

/** Vistoria assistida por IA de uma licença: só a fiscalização (SECONSER). */
export default function VistoriaIaPage() {
  const { id = '' } = useParams();
  const { podeEditar } = useAuth();
  const navigate = useNavigate();
  const [licenca, setLicenca] = useState<LicencaComTrechos | null>(null);
  const [vistorias, setVistorias] = useState<VistoriaIa[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  const carregar = useCallback(() => {
    listarVistorias(id).then(setVistorias).catch(setError);
  }, [id]);

  useEffect(() => {
    buscarLicenca(id).then(setLicenca).catch(setError);
    carregar();
  }, [id, carregar]);

  if (!podeEditar) return <Aviso tom="atencao">A vistoria assistida é exclusiva da fiscalização (SECONSER).</Aviso>;
  if (error) return <ErrorNote error={error} />;
  if (!licenca || !vistorias) return <Spinner />;

  const titulo = licenca.numero ? `Licença ${licenca.numero}` : 'Licença sem número';
  return (
    <div className="space-y-6">
      <Titulo
        trilha={<><Link to="/obras" className="hover:underline">Obras</Link> / <Link to={`/obras/${id}`} className="hover:underline">{titulo}</Link> / Vistoria</>}
        titulo="Vistoria assistida"
        descricao="Envie a descrição e as fotos da intervenção. A IA compara com a licença, aponta inconsistências e sugere prioridades de ação para sua decisão."
        acoes={<><Button variant="secondary" onClick={() => navigate('/vistorias')}>Vistoria sem licença</Button><Button variant="secondary" onClick={carregar}>Atualizar</Button></>}
      />
      <FormVistoria licencaId={id} onEnviada={carregar} />
      <h2 className="font-display text-xl font-bold text-tinta-900">Vistorias desta licença</h2>
      {vistorias.length === 0
        ? <p className="text-sm text-tinta-600">Nenhuma vistoria registrada.</p>
        : vistorias.map((v) => <RelatorioVistoria key={v.id} vistoria={v} onAtualizada={carregar} />)}
    </div>
  );
}
