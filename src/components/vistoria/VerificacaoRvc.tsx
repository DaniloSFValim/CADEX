import { useEffect, useState } from 'react';
import { ErrorNote, Spinner } from '../ui';
import { ConferirArquivo } from '../ConferirArquivo';
import { dataDoDia } from '../../lib/vistoriaCampos';
import { TIPO_VISTORIA_LABEL, type TipoVistoria } from '../../lib/vistoriaIa';
import { dataHoraEmissao, hashLegivel } from '../../lib/vistoriaPdf';
import { verificarRvc, type VerificacaoRvc as Dados } from '../../lib/verificacaoRvc';

/**
 * Conferência pública do relatório fotográfico (RVC) pelo código do rodapé. Mostra só o que o
 * próprio relatório imprime e, se a pessoa escolher o PDF que recebeu, compara o arquivo com o
 * emitido. O arquivo é lido no navegador e não é enviado a lugar nenhum.
 */
export function VerificacaoRvc({ codigo }: { codigo: string }) {
  const [dados, setDados] = useState<Dados | null | undefined>(undefined);
  const [erro, setErro] = useState<unknown>(null);
  useEffect(() => {
    let vivo = true;
    verificarRvc(codigo).then((r) => { if (vivo) setDados(r); }).catch((e) => { if (vivo) setErro(e); });
    return () => { vivo = false; };
  }, [codigo]);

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

          {dados.hash_arquivo ? (
            <ConferirArquivo
              rotulo="Escolher o PDF do relatório"
              oQue="relatório"
              conferir={async (h) => ({ confere: h === dados.hash_arquivo })}
              semRegistro=""
            />
          ) : (
            <div className="cartao p-5">
              <h2 className="font-semibold text-tinta-900">Conferir o arquivo recebido</h2>
              <p className="mt-1 text-sm text-tinta-600">Este relatório foi emitido antes da conferência de arquivo. Compare o hash do rodapé com o mostrado acima.</p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
