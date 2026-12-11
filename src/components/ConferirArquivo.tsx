import { useState, type ChangeEvent, type ReactNode } from 'react';
import { ErrorNote } from './ui';
import { hashDoArquivo } from '../lib/verificacaoRvc';

/** Resposta da conferência: `null` quando não há arquivo registrado para comparar. */
export type ResultadoConferencia = { confere: boolean; detalhe?: ReactNode } | null;

/**
 * Cartão "Conferir o arquivo recebido", o mesmo no RVC, nos documentos oficiais e nas licenças.
 * O hash do PDF escolhido é calculado no navegador; o arquivo nunca é enviado.
 */
export function ConferirArquivo({ rotulo, conferir, semRegistro, oQue = 'documento' }: {
  /** Nome acessível do seletor, ex.: "Escolher o PDF do relatório". */
  rotulo: string;
  /** Compara o hash; devolve `null` quando não há arquivo registrado. */
  conferir: (hash: string) => Promise<ResultadoConferencia>;
  /** Texto quando o documento foi emitido antes da conferência de arquivo. */
  semRegistro: ReactNode;
  oQue?: string;
}) {
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState<unknown>(null);
  const [resultado, setResultado] = useState<{ nome: string; r: ResultadoConferencia } | null>(null);

  async function escolher(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = '';
    if (!arquivo) return;
    setLendo(true);
    setErro(null);
    try {
      setResultado({ nome: arquivo.name, r: await conferir(await hashDoArquivo(arquivo)) });
    } catch (err) {
      setErro(err);
    } finally {
      setLendo(false);
    }
  }

  return (
    <div className="cartao p-5">
      <h2 className="font-semibold text-tinta-900">Conferir o arquivo recebido</h2>
      <p className="mt-1 text-sm text-tinta-600">Escolha o PDF que você recebeu. Ele é comparado aqui no seu navegador, sem ser enviado.</p>
      <label className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-md bg-white px-4 py-2 text-sm font-semibold text-tinta-800 ring-1 ring-inset ring-tinta-400 hover:bg-tinta-50">
        <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => void escolher(e)} aria-label={rotulo} />
        {lendo ? 'Conferindo…' : 'Escolher PDF'}
      </label>
      {resultado && resultado.r === null && <p role="status" className="mt-3 text-sm text-tinta-700">{semRegistro}</p>}
      {resultado?.r?.confere && (
        <div role="status" className="mt-3 rounded-md bg-alta-suave px-3 py-2 text-sm text-alta">
          <p className="font-semibold">Arquivo idêntico ao emitido pelo CADEX ({resultado.nome}).</p>
          {resultado.r.detalhe && <p className="mt-1 text-tinta-800">{resultado.r.detalhe}</p>}
        </div>
      )}
      {resultado?.r && !resultado.r.confere && (
        <p role="status" className="mt-3 rounded-md bg-baixa-suave px-3 py-2 text-sm font-semibold text-baixa">
          Este arquivo não é um {oQue} emitido com este código: foi alterado, é de outra emissão ou foi assinado depois de baixado ({resultado.nome}).
        </p>
      )}
      <ErrorNote error={erro} />
    </div>
  );
}
