import { useCallback, useEffect, useState } from 'react';
import { Aviso } from '../components/Aviso';
import { Button, ErrorNote, Spinner, Titulo } from '../components/ui';
import { FormVistoria } from '../components/vistoria/FormVistoria';
import { RelatorioVistoria } from '../components/vistoria/RelatorioVistoria';
import { useAuth } from '../lib/auth';
import { listarVistorias, type VistoriaIa } from '../lib/vistoriaIa';

/** Vistoria assistida de qualquer tipo, com ou sem licença: só a fiscalização (SECONSER). */
export default function VistoriasPage() {
  const { podeEditar } = useAuth();
  const [vistorias, setVistorias] = useState<VistoriaIa[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  const carregar = useCallback(() => { listarVistorias().then(setVistorias).catch(setError); }, []);
  useEffect(() => { if (podeEditar) carregar(); }, [podeEditar, carregar]);

  if (!podeEditar) return <Aviso tom="atencao">A vistoria assistida é exclusiva da fiscalização (SECONSER).</Aviso>;
  if (error) return <ErrorNote error={error} />;
  if (!vistorias) return <Spinner />;

  return (
    <div className="space-y-6">
      <Titulo
        titulo="Vistoria assistida"
        descricao="Para qualquer vistoria: obra sem licença, denúncia, rotina, pós-obra e outras. Envie local, descrição e fotos; a IA aponta inconsistências e sugere prioridades de ação para sua decisão. Para comparar com uma licença, abra a vistoria pela ficha da obra."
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
