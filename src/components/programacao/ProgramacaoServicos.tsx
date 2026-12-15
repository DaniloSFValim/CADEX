import { useCallback, useEffect, useState } from 'react';
import { ErrorNote, Spinner } from '../ui';
import { listarComunicacoes, type ComunicacaoServico } from '../../lib/comunicacoes';
import { listarProgramacoes, type ProgramacaoSemanal } from '../../lib/programacao';
import { ConfirmacaoServicos } from './ConfirmacaoServicos';
import { SemanaProgramacao } from './SemanaProgramacao';

/**
 * Programação semanal e confirmação dos serviços, no portal da empresa de telecom. As duas seções
 * leem os mesmos dados: comunicações da empresa e programações semanais.
 */
export default function ProgramacaoServicos({ empresa, versao = 0, onAlterado }: {
  empresa: { id: string; codigo_cadex: string };
  /** Muda quando as comunicações avulsas mudam em outra seção. */
  versao?: number;
  onAlterado?: () => void;
}) {
  const [lista, setLista] = useState<ComunicacaoServico[] | null>(null);
  const [programacoes, setProgramacoes] = useState<ProgramacaoSemanal[]>([]);
  const [erro, setErro] = useState<unknown>(null);

  const carregar = useCallback(
    () => Promise.all([listarComunicacoes(empresa.id), listarProgramacoes(empresa.id)])
      .then(([c, p]) => { setLista(c); setProgramacoes(p); setErro(null); })
      .catch(setErro),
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
      <SemanaProgramacao empresa={empresa} lista={lista} programacoes={programacoes} onAlterado={alterado} />
      <ConfirmacaoServicos lista={lista} programacoes={programacoes} onAlterado={alterado} />
    </div>
  );
}
