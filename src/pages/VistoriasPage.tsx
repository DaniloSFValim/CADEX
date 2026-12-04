import { useCallback, useEffect, useState } from 'react';
import { Aviso } from '../components/Aviso';
import { Button, ErrorNote, Spinner, Titulo } from '../components/ui';
import { FormVistoria } from '../components/vistoria/FormVistoria';
import { RelatorioVistoria } from '../components/vistoria/RelatorioVistoria';
import { useAuth } from '../lib/auth';
import { listarVistorias, type VistoriaIa } from '../lib/vistoriaIa';

/** Local único dos relatórios fotográficos de vistoria, com ou sem licença: só a fiscalização (SECONSER). */
export default function VistoriasPage() {
  const { podeEditar } = useAuth();
  const [vistorias, setVistorias] = useState<VistoriaIa[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  const carregar = useCallback(() => { listarVistorias().then(setVistorias).catch(setError); }, []);
  useEffect(() => { if (podeEditar) carregar(); }, [podeEditar, carregar]);

  if (!podeEditar) return <Aviso tom="atencao">Os relatórios de vistoria são exclusivos da fiscalização (SECONSER).</Aviso>;
  if (error) return <ErrorNote error={error} />;
  if (!vistorias) return <Spinner />;

  return (
    <div className="space-y-6">
      <Titulo
        titulo="Relatórios de vistoria"
        descricao="Fiscalização de Serviços Concedidos · SECONSER"
        acoes={<Button variant="secondary" onClick={carregar}>Atualizar</Button>}
      />
      <FormVistoria onEnviada={carregar} />
      <h2 className="font-display text-xl font-bold text-tinta-900">Vistorias recentes</h2>
      {vistorias.length === 0
        ? <p className="text-sm text-tinta-600">Nenhuma vistoria registrada.</p>
        : vistorias.map((v) => <RelatorioVistoria key={v.id} vistoria={v} onAtualizada={carregar} />)}
    </div>
  );
}
