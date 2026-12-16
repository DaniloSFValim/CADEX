import { useCallback, useEffect, useRef, useState } from 'react';
import { resolverDesafio } from '../../lib/provaTrabalho';
import { pedirDesafio, type SolucaoCaptcha } from '../../lib/solicitacoesAcesso';

/**
 * Verificação contra robôs do pedido público de acesso: captcha próprio, por prova de trabalho, sem
 * serviço de terceiros. Começa quando a pessoa entra no formulário, roda enquanto ela preenche e o
 * envio só espera o que faltar. Cada solução vale um envio: depois dele, outra é calculada.
 */
type Estado = 'parada' | 'calculando' | 'pronta' | 'falhou';
type Solucao = SolucaoCaptcha & { expira: number };

export function useVerificacaoRobo() {
  const atual = useRef<Promise<Solucao> | null>(null);
  const cancelar = useRef<AbortController | null>(null);
  const [estado, setEstado] = useState<Estado>('parada');

  useEffect(() => () => cancelar.current?.abort(), []);

  const iniciar = useCallback((): Promise<Solucao> => {
    if (atual.current) return atual.current;
    const controle = new AbortController();
    cancelar.current = controle;
    setEstado('calculando');
    const p = (async () => {
      const d = await pedirDesafio();
      const nonce = await resolverDesafio(d.desafio, d.bits, controle.signal);
      return { desafio: d.desafio, nonce, expira: d.expira };
    })();
    atual.current = p;
    p.then(
      () => { if (atual.current === p) setEstado('pronta'); },
      () => { if (atual.current === p) { atual.current = null; setEstado(controle.signal.aborted ? 'parada' : 'falhou'); } },
    );
    return p;
  }, []);

  /** A solução para um envio (espera o cálculo, se ainda não acabou). Depois dela, começa outra. */
  const usar = useCallback(async (): Promise<SolucaoCaptcha> => {
    let s = await iniciar();
    if (s.expira * 1000 - Date.now() < 30_000) {
      atual.current = null;
      s = await iniciar();
    }
    atual.current = null;
    setEstado('parada');
    return { desafio: s.desafio, nonce: s.nonce };
  }, [iniciar]);

  return { estado, iniciar, usar };
}

const TEXTO: Record<Estado, string> = {
  parada: 'Automática: começa quando você preencher o formulário.',
  calculando: 'Em andamento: o navegador faz um cálculo curto. Pode continuar preenchendo.',
  pronta: 'Concluída.',
  falhou: 'Não concluída. Confira a conexão; ela é refeita ao enviar.',
};

/** Situação visível da verificação (sem anúncio a leitor de tela a cada mudança: o envio diz o que importa). */
export function SituacaoVerificacao({ estado }: { estado: Estado }) {
  return (
    <div role="group" aria-label="Verificação contra robôs" className="text-sm text-tinta-600">
      <p>
        <span className="font-medium text-tinta-800">Verificação contra robôs. </span>
        {TEXTO[estado]}
      </p>
      <p className="mt-1 text-xs text-tinta-500">Feita no próprio CADEX, sem serviço de terceiros.</p>
    </div>
  );
}
