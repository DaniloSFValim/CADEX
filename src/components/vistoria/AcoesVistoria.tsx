import { useState } from 'react';
import { Button } from '../ui';
import { Dialogo } from '../Dialogo';
import { Aviso } from '../Aviso';
import { PublicIcon } from '../PublicIcon';
import { FormVistoria } from './FormVistoria';
import { excluirVistoria, type VistoriaIa } from '../../lib/vistoriaIa';
import { prepararVistoriaPdf, type PdfPreparado } from '../../lib/vistoriaPdf';
import { PreviewRelatorio } from './PreviewRelatorio';
export function AcoesVistoria({ vistoria, onAtualizada }: { vistoria: VistoriaIa; onAtualizada: () => void }) {
  const [aberto, setAberto] = useState(false);
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [previa, setPrevia] = useState<PdfPreparado | null>(null);
  async function executar(acao: () => Promise<void>) {
    setOcupado(true); setErro('');
    try { await acao(); } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível concluir.'); }
    finally { setOcupado(false); onAtualizada(); }
  }
  return <div className="space-y-3">
    <div className="flex flex-wrap gap-2">
      <Button variant="secondary" onClick={() => setAberto(true)} disabled={ocupado}>Editar vistoria</Button>
      <Button variant="secondary" onClick={() => void executar(async () => setPrevia(await prepararVistoriaPdf(vistoria)))} disabled={ocupado}><PublicIcon name="print"/>{ocupado ? 'Aguarde…' : 'Visualizar PDF'}</Button>
      <Button variant="secondary" onClick={() => setConfirmarExclusao(true)} disabled={ocupado}>Excluir relatório</Button>
    </div>
    {erro && <Aviso tom="erro" role="alert">{erro}</Aviso>}
    <PreviewRelatorio previa={previa} onFechar={() => setPrevia(null)} />
    <Dialogo aberto={aberto} onFechar={() => setAberto(false)} titulo="Editar vistoria">
      {aberto && <FormVistoria vistoria={vistoria} licencaId={vistoria.licenca_id} onEnviada={() => { setAberto(false); onAtualizada(); }}/ >}
    </Dialogo>
    <Dialogo aberto={confirmarExclusao} onFechar={() => setConfirmarExclusao(false)} titulo="Excluir relatório" largura="max-w-md">
      <div className="space-y-4 text-sm">
        <p>Excluir o relatório{vistoria.numero !== null ? ` nº ${vistoria.numero}` : ''} e as {vistoria.fotos.length} foto(s)? Esta ação não pode ser desfeita.</p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmarExclusao(false)} disabled={ocupado}>Cancelar</Button>
          <Button onClick={() => { setConfirmarExclusao(false); void executar(() => excluirVistoria(vistoria)); }} disabled={ocupado}>Excluir definitivamente</Button>
        </div>
      </div>
    </Dialogo>
  </div>;
}
