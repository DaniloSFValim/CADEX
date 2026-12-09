import { useCallback, useEffect, useState } from 'react';
import { Aviso } from '../components/Aviso';
import { AvisoFlutuante } from '../components/AvisoFlutuante';
import { Dialogo } from '../components/Dialogo';
import { ListaAvisos } from '../components/avisos/ListaAvisos';
import { FormAviso } from '../components/avisos/FormAviso';
import { Button, ErrorNote, Spinner, Titulo } from '../components/ui';
import { useAuth } from '../lib/auth';
import { encerrarAviso, listarAvisos, type AvisoPublico } from '../lib/avisosPublicos';

/** Avisos do banner da página inicial: só o gestor publica, edita e encerra. */
export default function AvisosPage() {
  const { podeEditar } = useAuth();
  const [avisos, setAvisos] = useState<AvisoPublico[] | null>(null);
  const [erro, setErro] = useState<unknown>(null);
  const [editando, setEditando] = useState<AvisoPublico | 'novo' | null>(null);
  const [mensagem, setMensagem] = useState<string | null>(null);

  const carregar = useCallback(() => { listarAvisos().then(setAvisos).catch(setErro); }, []);
  useEffect(() => { if (podeEditar) carregar(); }, [podeEditar, carregar]);

  if (!podeEditar) return <Aviso tom="atencao">Os avisos públicos são publicados só pelo gestor.</Aviso>;

  async function encerrar(a: AvisoPublico) {
    if (!window.confirm(`Tirar do ar agora o aviso "${a.titulo}"? Depois de encerrado, ele não volta: publique outro se precisar.`)) return;
    try {
      await encerrarAviso(a.id);
      setMensagem('Aviso encerrado. Ele já não aparece na página inicial.');
      carregar();
    } catch (e) {
      setErro(e);
    }
  }

  return (
    <div className="space-y-6">
      <Titulo
        titulo="Avisos públicos"
        descricao="Banner no topo da página inicial: interdições, desvios, obras públicas e serviços que afetam a cidade. Cada aviso sai do ar sozinho no fim do período."
        acoes={<Button onClick={() => setEditando('novo')}>Novo aviso</Button>}
      />
      <ErrorNote error={erro} />
      {avisos ? <ListaAvisos avisos={avisos} onEditar={setEditando} onEncerrar={encerrar} /> : !erro && <Spinner />}

      <Dialogo aberto={editando !== null} onFechar={() => setEditando(null)}
               titulo={editando === 'novo' ? 'Novo aviso público' : 'Editar aviso público'}
               descricao="Aparece para qualquer pessoa na página inicial durante o período escolhido.">
        {editando !== null && (
          <FormAviso aviso={editando === 'novo' ? undefined : editando} onCancelar={() => setEditando(null)}
                     onSalvo={(m) => { setEditando(null); setMensagem(m); carregar(); }} />
        )}
      </Dialogo>
      <AvisoFlutuante mensagem={mensagem} onFechar={() => setMensagem(null)} />
    </div>
  );
}
