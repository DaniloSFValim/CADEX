import { useState } from 'react';
import { Button } from '../ui';
import { Dialogo } from '../Dialogo';
import { Aviso } from '../Aviso';
import { PublicIcon } from '../PublicIcon';
import { FormVistoria } from './FormVistoria';
import { reanalisarVistoria, type VistoriaIa } from '../../lib/vistoriaIa';
import { baixarVistoriaPdf } from '../../lib/vistoriaPdf';
export function AcoesVistoria({ vistoria, onAtualizada }: { vistoria: VistoriaIa; onAtualizada: () => void }) {
  const [aberto, setAberto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  async function executar(acao: () => Promise<void>) {
    setOcupado(true); setErro('');
    try { await acao(); } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível concluir.'); }
    finally { setOcupado(false); onAtualizada(); }
  }
  return <div className="space-y-3">
    <div className="flex flex-wrap gap-2">
      <Button variant="secondary" onClick={() => setAberto(true)} disabled={ocupado}>Editar vistoria</Button>
      <Button variant="secondary" onClick={() => void executar(() => baixarVistoriaPdf(vistoria))} disabled={ocupado}><PublicIcon name="print"/>Exportar PDF</Button>
      <Button variant="secondary" onClick={() => void executar(() => reanalisarVistoria(vistoria.id))} disabled={ocupado}>{ocupado ? 'Aguarde…' : 'Reexecutar IA'}</Button>
    </div>
    {erro && <Aviso tom="erro" role="alert">{erro}</Aviso>}
    <Dialogo aberto={aberto} onFechar={() => setAberto(false)} titulo="Editar vistoria">
      {aberto && <FormVistoria vistoria={vistoria} licencaId={vistoria.licenca_id} onEnviada={() => { setAberto(false); onAtualizada(); }}/ >}
    </Dialogo>
  </div>;
}
