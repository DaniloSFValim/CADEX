import { useCallback, useEffect, useState } from 'react';
import { ErrorNote, Spinner } from '../ui';
import { listarComunicacoes, type ComunicacaoServico } from '../../lib/comunicacoes';
import { ConfirmacaoServicos } from './ConfirmacaoServicos';

/**
 * Confirmação de execução dos serviços programados, no portal da empresa: lê as comunicações da
 * empresa e recarrega quando a seção de serviços muda (`versao`).
 */
export default function ServicosAConfirmar({ empresa, versao = 0, onAlterado }: {
  empresa: { id: string };
  /** Muda quando um serviço é registrado na seção de serviços. */
  versao?: number;
  onAlterado?: () => void;
}) {
  const [lista, setLista] = useState<ComunicacaoServico[] | null>(null);
  const [erro, setErro] = useState<unknown>(null);

  const carregar = useCallback(
    () => listarComunicacoes(empresa.id).then((c) => { setLista(c); setErro(null); }).catch(setErro),
    [empresa.id],
  );
  useEffect(() => { void carregar(); }, [carregar, versao]);

  const alterado = async () => {
    await carregar();
    onAlterado?.();
  };

  if (!lista) return erro ? <ErrorNote error={erro} /> : <Spinner />;
  return (
    <div className="space-y-6">
      <ErrorNote error={erro} />
      <ConfirmacaoServicos lista={lista} onAlterado={alterado} />
    </div>
  );
}
