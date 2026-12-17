import { useEffect, useState } from 'react';
import { Indicadores } from '../Indicadores';
import { buscarEstatisticasPublicas, type EstatisticasPublicas } from '../../lib/obras';

/** O tamanho do cadastro, no pé da entrada. Se a contagem falhar, a seção não aparece. */
export function RegistroCadex() {
  const [estat, setEstat] = useState<EstatisticasPublicas | null>(null);
  useEffect(() => { void buscarEstatisticasPublicas().then(setEstat); }, []);
  if (!estat) return null;
  return (
    <section aria-labelledby="historico-titulo" className="mt-10 border-t border-tinta-200 pt-8">
      <h2 id="historico-titulo" className="text-sm! font-semibold text-tinta-600">No registro do CADEX</h2>
      <div className="mt-4">
        <Indicadores colunas={3} itens={[
          { rotulo: 'Licenças autorizadas nos últimos 12 meses', valor: estat.autorizadas_12m },
          { rotulo: 'Obras concluídas nos últimos 5 anos', valor: estat.concluidas_5a },
          { rotulo: estat.executoras === 1 ? 'Empresa executora' : 'Empresas executoras', valor: estat.executoras },
        ]} />
      </div>
    </section>
  );
}
