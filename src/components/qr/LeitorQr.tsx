import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { destinoQr } from '../../lib/leitorQr';
import { Dialogo } from '../Dialogo';
import { PublicIcon } from '../PublicIcon';
import { Button, inputClass } from '../ui';
import { useCameraQr } from './useCameraQr';

export default function LeitorQr({ onFechar }: { onFechar: () => void }) {
  const navigate = useNavigate();
  const video = useRef<HTMLVideoElement>(null);
  const arquivo = useRef<HTMLInputElement>(null);
  const [ligada, setLigada] = useState(true);
  const [frente, setFrente] = useState(false);
  const [erro, setErro] = useState('');
  const [texto, setTexto] = useState('');
  const [busy, setBusy] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);
  const fechar = () => { vivo.current = false; setLigada(false); onFechar(); };
  const onLido = useCallback((valor: string) => {
    if (!vivo.current) return;
    setLigada(false);
    const destino = destinoQr(valor, window.location.origin);
    if (destino) { vivo.current = false; onFechar(); navigate(destino); }
    else { setTexto(valor.slice(0, 2048)); setErro('Este QR Code não é uma página pública reconhecida do CADEX.'); }
  }, [navigate, onFechar]);
  const onErro = useCallback((mensagem: string) => { setLigada(false); setErro(mensagem); }, []);
  useCameraQr(video, ligada, frente, onLido, onErro);
  const tentar = () => { setTexto(''); setErro(''); setCopiado(false); setLigada(true); };
  const imagem = async (file: File | undefined) => {
    if (!file) return;
    setLigada(false); setTexto(''); setErro('');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setErro('Escolha uma imagem PNG, JPG ou WebP de até 5 MB.'); return;
    }
    setBusy(true);
    const url = URL.createObjectURL(file);
    try {
      const { BrowserQRCodeReader } = await import('@zxing/browser');
      const resultado = await new BrowserQRCodeReader().decodeFromImageUrl(url);
      onLido(resultado.getText());
    } catch { if (vivo.current) setErro('Não foi encontrado um QR Code legível nesta imagem.'); }
    finally { URL.revokeObjectURL(url); if (vivo.current) setBusy(false); }
  };
  return <Dialogo aberto onFechar={fechar} titulo="Escanear QR Code" largura="max-w-lg">
    <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg bg-tinta-900">
      <video ref={video} muted playsInline aria-label="Câmera para leitura do QR Code" className="h-full w-full object-cover" />
      {!ligada && <div className="absolute inset-0 grid place-items-center text-surface"><PublicIcon name="qr" width={64} height={64} /></div>}
    </div>
    {erro && <p role="alert" className="mt-3 text-sm text-baixa">{erro}</p>}
    {texto && <textarea aria-label="Conteúdo do QR Code desconhecido" className={`${inputClass} mt-3`} value={texto} readOnly rows={3} onFocus={(e) => e.currentTarget.select()} />}
    <div className="mt-4 flex flex-wrap gap-3">
      {ligada ? <Button variant="secondary" title="Alternar câmera" aria-label="Alternar câmera" onClick={() => setFrente((v) => !v)}><PublicIcon name="switchCamera" /></Button> : <Button variant="secondary" onClick={tentar}><PublicIcon name="qr" />Tentar novamente</Button>}
      <Button variant="secondary" disabled={busy} onClick={() => arquivo.current?.click()}><PublicIcon name="file" />{busy ? 'Lendo imagem…' : 'Escolher imagem'}</Button>
      <input ref={arquivo} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Imagem com QR Code" onChange={(e) => { void imagem(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
      {texto && <Button variant="secondary" onClick={() => { void navigator.clipboard?.writeText(texto).then(() => setCopiado(true)).catch(() => setErro('Selecione o texto acima e copie manualmente.')); if (!navigator.clipboard) setErro('Selecione o texto acima e copie manualmente.'); }}><PublicIcon name="copy" />Copiar texto</Button>}
    </div>
    {copiado && <p role="status" className="mt-3 text-sm text-alta">Texto copiado.</p>}
  </Dialogo>;
}
