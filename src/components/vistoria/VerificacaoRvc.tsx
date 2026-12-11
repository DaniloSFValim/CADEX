import { useEffect, useState, type ChangeEvent } from 'react';
import { ErrorNote, Spinner } from '../ui';
import { dataDoDia } from '../../lib/vistoriaCampos';
import { TIPO_VISTORIA_LABEL, type TipoVistoria } from '../../lib/vistoriaIa';
import { dataHoraEmissao, hashLegivel } from '../../lib/vistoriaPdf';
import { hashDoArquivo, verificarRvc, type VerificacaoRvc as Dados } from '../../lib/verificacaoRvc';

type Conferencia = { estado: 'igual' | 'diferente'; nome: string } | null;

/**
 * Conferência pública do relatório fotográfico (RVC) pelo código do rodapé. Mostra só o que o
 * próprio relatório imprime e, se a pessoa escolher o PDF que recebeu, compara o arquivo com o
 * emitido. O arquivo é lido no navegador e não é enviado a lugar nenhum.
 */
export function VerificacaoRvc({ codigo }: { codigo: string }) {
  const [dados, setDados] = useState<Dados | null | undefined>(undefined);
  const [erro, setErro] = useState<unknown>(null);
  const [conferencia, setConferencia] = useState<Conferencia>(null);
  const [lendo, setLendo] = useState(false);

  useEffect(() => {
    let vivo = true;
    verificarRvc(codigo).then((r) => { if (vivo) setDados(r); }).catch((e) => { if (vivo) setErro(e); });
    return () => { vivo = false; };
  }, [codigo]);

  async function conferir(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    if (!arquivo || !dados?.hash_arquivo) return;
    setLendo(true);
    try {
      const h = await hashDoArquivo(arquivo);
      setConferencia({ estado: h === dados.hash_arquivo ? 'igual' : 'diferente', nome: arquivo.name });
    } catch (err) {
      setErro(err);
    } finally {
      setLendo(false);
    }
  }

  return (
    <section className="mt-8" aria-live="polite">
      <ErrorNote error={erro} />
      {dados === undefined && !erro && <Spinner />}
      {dados === null && (
        <div className="cartao border-l-[6px] border-baixa p-5">
          <p className="font-semibold text-baixa">Relatório não encontrado</p>
          <p className="mt-1 text-sm text-tinta-600">Confira o código impresso no rodapé do relatório. Relatórios falsificados ou alterados não aparecem aqui.</p>
        </div>
      )}
      {dados && (
        <div className="space-y-4">
          <div className="cartao border-l-[6px] border-alta p-5">
            <p className="font-semibold text-alta">Relatório emitido pelo CADEX</p>
            <h2 className="mt-2 font-semibold text-tinta-900">Relatório fotográfico de vistoria (RVC){dados.numero !== null ? ` nº ${dados.numero}` : ''}</h2>
            <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              <div><dt className="text-tinta-500">Data do relatório</dt><dd className="text-tinta-800">{dataDoDia(dados.data_relatorio)}</dd></div>
              <div><dt className="text-tinta-500">Tipo</dt><dd className="text-tinta-800">{TIPO_VISTORIA_LABEL[dados.tipo as TipoVistoria] ?? dados.tipo}</dd></div>
              <div><dt className="text-tinta-500">Emitido por</dt><dd className="text-tinta-800">{dados.emissor_nome}{dados.emissor_cargo ? ` · ${dados.emissor_cargo}` : ''}</dd></div>
              <div><dt className="text-tinta-500">Emitido em</dt><dd className="text-tinta-800">{dataHoraEmissao(dados.emitido_em)}</dd></div>
              <div className="sm:col-span-2"><dt className="text-tinta-500">Hash do conteúdo (SHA-256), igual ao do rodapé</dt><dd className="tabular break-all text-xs text-tinta-800">{hashLegivel(dados.hash)}</dd></div>
            </dl>
            <p className="mt-5 text-xs text-tinta-500">
              O CADEX registra a emissão; a assinatura do relatório é feita no processo SEI.
            </p>
          </div>

          <div className="cartao p-5">
            <h2 className="font-semibold text-tinta-900">Conferir o arquivo recebido</h2>
            {dados.hash_arquivo ? (
              <>
                <p className="mt-1 text-sm text-tinta-600">Escolha o PDF que você recebeu. Ele é comparado aqui no seu navegador, sem ser enviado.</p>
                <label className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-md bg-white px-4 py-2 text-sm font-semibold text-tinta-800 ring-1 ring-inset ring-tinta-400 hover:bg-tinta-50">
                  <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => void conferir(e)} aria-label="Escolher o PDF do relatório" />
                  {lendo ? 'Conferindo…' : 'Escolher PDF'}
                </label>
                {conferencia?.estado === 'igual' && (
                  <p role="status" className="mt-3 rounded-md bg-alta-suave px-3 py-2 text-sm font-semibold text-alta">
                    Arquivo idêntico ao emitido ({conferencia.nome}).
                  </p>
                )}
                {conferencia?.estado === 'diferente' && (
                  <p role="status" className="mt-3 rounded-md bg-baixa-suave px-3 py-2 text-sm font-semibold text-baixa">
                    Este arquivo não é o emitido com este código: foi alterado ou é de outra emissão ({conferencia.nome}).
                  </p>
                )}
              </>
            ) : (
              <p className="mt-1 text-sm text-tinta-600">Este relatório foi emitido antes da conferência de arquivo. Compare o hash do rodapé com o mostrado acima.</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
