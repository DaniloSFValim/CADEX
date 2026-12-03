import { useState } from 'react';
import { Button, ErrorNote, Field, inputClass } from '../ui';
import { dataBR } from '../Situacao';
import { prorrogarLicenca, rotuloProrrogacao, dentroDoPrazoDeAcao, prazoDeAcaoAte, type LicencaComTrechos } from '../../lib/licencas';

export function Validade({ licenca, hoje, onProrrogada }: { licenca: LicencaComTrechos; hoje: string; onProrrogada: () => Promise<void> }) {
  const [nova, setNova] = useState('');
  const [pedidoEmpresa, setPedidoEmpresa] = useState(false);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<unknown>(null);
  const vencida = !!licenca.validade_ate && hoje > licenca.validade_ate;
  const prorrogar = async () => {
    setBusy(true);
    setErro(null);
    try {
      await prorrogarLicenca(licenca.id, nova);
      setNova('');
      await onProrrogada();
    } catch (e) {
      setErro(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="cartao mb-10 p-5" aria-label="Validade da licença">
      <h2 className="font-display text-base font-bold text-tinta-900">Validade</h2>
      <>
        <>
          <p className="mt-2 text-sm text-tinta-700">
            {licenca.validade_ate
              ? <>Válida até <strong>{dataBR(licenca.validade_ate)}</strong>{vencida ? ' (vencida)' : ''}. A licença vale 30 dias a partir do início, salvo prorrogação.{licenca.prorrogacoes > 0 && <> Já prorrogada: {rotuloProrrogacao(licenca.prorrogacoes)}.</>}</>
              : 'Sem validade registrada. Informe o início da obra ou serviço e salve para calcular.'}
          </p>
          {!dentroDoPrazoDeAcao(licenca.inicio_previsto, hoje) && (
            <p className="mt-3 text-sm text-tinta-600">
              Fora do prazo: a prorrogação só é pedida até {dataBR(prazoDeAcaoAte(licenca.inicio_previsto!))}, 30 dias a partir do início.
            </p>
          )}
          {dentroDoPrazoDeAcao(licenca.inicio_previsto, hoje) && (<>
          <p className="mt-3 text-sm text-tinta-600">A prorrogação é sempre a pedido da empresa.</p>
          <label className="mt-3 flex items-center gap-2 text-sm text-tinta-700">
            <input type="checkbox" checked={pedidoEmpresa} onChange={(e) => setPedidoEmpresa(e.target.checked)} />
            O pedido foi feito pela empresa
          </label>
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <Field label="Nova validade">
              <input type="date" className={inputClass} value={nova} min={licenca.validade_ate ?? hoje}
                     onChange={(e) => setNova(e.target.value)} />
            </Field>
            <Button type="button" variant="secondary" disabled={!nova || !pedidoEmpresa || busy} onClick={() => void prorrogar()}>
              {busy ? 'Prorrogando…' : 'Prorrogar validade'}
            </Button>
          </div>
          </>)}
          <div className="mt-2"><ErrorNote error={erro} /></div>
        </>
      </>
    </section>
  );
}
