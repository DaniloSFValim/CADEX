import { useEffect } from 'react';
import { mensagemCamera } from '../../lib/leitorQr';

interface Detector { detect(video: HTMLVideoElement): Promise<{ rawValue: string }[]> }
interface ConstrutorDetector { new (opcoes: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> }

/** Recursos de câmera pertencem a uma única sessão e são liberados inclusive após cancelamento durante a permissão. */
export function useCameraQr(video: React.RefObject<HTMLVideoElement>, ligada: boolean, frente: boolean, onLido: (texto: string) => void, onErro: (mensagem: string) => void) {
  useEffect(() => {
    if (!ligada) return;
    let cancelado = false;
    let stream: MediaStream | undefined;
    let controles: { stop(): void } | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const parar = () => {
      cancelado = true;
      if (timer) clearTimeout(timer);
      controles?.stop();
      stream?.getTracks().forEach((t) => t.stop());
      if (video.current) video.current.srcObject = null;
    };
    const aoOcultar = () => { if (document.hidden) { parar(); onErro('Câmera pausada. Toque em tentar novamente ao voltar.'); } };
    document.addEventListener('visibilitychange', aoOcultar);
    const iniciar = async () => {
      if (!navigator.mediaDevices?.getUserMedia) { onErro('Câmera indisponível neste navegador. Escolha uma imagem com o QR Code.'); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: frente ? 'user' : 'environment' } } });
        if (cancelado || !video.current) { stream.getTracks().forEach((t) => t.stop()); return; }
        const visor = video.current;
        visor.srcObject = stream;
        await visor.play();
        if (cancelado) return;
        const Nativo = (window as unknown as { BarcodeDetector?: ConstrutorDetector }).BarcodeDetector;
        const suportaQr = Nativo && (!Nativo.getSupportedFormats || (await Nativo.getSupportedFormats()).includes('qr_code'));
        if (cancelado) return;
        if (Nativo && suportaQr) {
          const detector = new Nativo({ formats: ['qr_code'] });
          const ler = async () => {
            if (cancelado) return;
            try {
              const resultado = await detector.detect(visor);
              if (!cancelado && resultado[0]?.rawValue) { onLido(resultado[0].rawValue); parar(); return; }
            } catch { /* Um quadro sem código não interrompe a leitura. */ }
            if (!cancelado) timer = setTimeout(() => { void ler(); }, 250);
          };
          void ler();
        } else {
          const { BrowserQRCodeReader } = await import('@zxing/browser');
          if (cancelado) return;
          controles = await new BrowserQRCodeReader().decodeFromStream(stream, visor, (resultado, _erro, controle) => {
            if (resultado && !cancelado) { onLido(resultado.getText()); controle.stop(); parar(); }
          });
          if (cancelado) controles.stop();
        }
      } catch (e) {
        if (!cancelado) { onErro(mensagemCamera(e)); parar(); }
      }
    };
    void iniciar();
    return () => { document.removeEventListener('visibilitychange', aoOcultar); parar(); };
  }, [video, ligada, frente, onLido, onErro]);
}
