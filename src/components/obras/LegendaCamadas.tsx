import { PublicIcon } from '../PublicIcon';
import { CAMADAS, MAPAS, type Camada, type DefinicaoCamada, type MapaPublico } from '../../lib/camadasPublicas';

/** A marca da camada, igual à do mapa (cor e forma), só decorativa. */
function Marca({ c }: { c: DefinicaoCamada }) {
  if (c.marca === 'obra') return <span aria-hidden="true" className="inline-block h-3 w-5 flex-none rounded-full" style={{ background: c.cor }} />;
  const linha = c.marca === 'quadrado' ? 'border-dashed' : '';
  const forma = c.marca === 'triangulo' ? { clipPath: 'polygon(50% 0, 100% 100%, 0 100%)' } : undefined;
  return (
    <span aria-hidden="true" className="inline-flex w-5 flex-none items-center gap-0.5">
      <span className={`inline-block h-0 w-2.5 border-t-[4px] ${linha}`} style={{ borderColor: c.cor }} />
      <span className={`inline-block h-2.5 w-2.5 ${c.marca === 'circulo' ? 'rounded-full' : ''}`} style={{ background: c.cor, ...forma }} />
    </span>
  );
}

/** Grupos da legenda em cada mapa: no de serviços, eles vêm antes e as obras são as em andamento. */
const GRUPOS: Record<MapaPublico, { valor: DefinicaoCamada['grupo']; titulo: string }[]> = {
  servicos: [
    { valor: 'servicos', titulo: 'Serviços das empresas' },
    { valor: 'obras', titulo: 'Obras em andamento' },
  ],
  obras: [{ valor: 'obras', titulo: 'Obras' }],
};

/**
 * Legenda que é o filtro: cada camada tem caixa de marcar, a contagem do que está no mapa e uma
 * definição prática. Camada vazia continua na legenda, dizendo que não há nada, para o cidadão
 * saber que aquilo é acompanhado. Mostra só as camadas do mapa aberto.
 */
export function LegendaCamadas({ mapa, marcadas, contagens, onMudar }: {
  mapa: MapaPublico; marcadas: Camada[]; contagens: Record<Camada, number>; onMudar: (camadas: Camada[]) => void;
}) {
  const doMapa = MAPAS[mapa].camadas;
  const alternar = (c: Camada, ligar: boolean) =>
    onMudar(ligar ? CAMADAS.map((x) => x.valor).filter((v) => v === c || marcadas.includes(v)) : marcadas.filter((v) => v !== c));
  return (
    <fieldset className="rounded-lg border border-tinta-200 bg-white p-4 shadow-sm">
      <legend className="float-left mb-3 inline-flex w-full items-center gap-2 text-sm font-semibold text-tinta-900">
        <PublicIcon name="layers" className="text-marca-700" />Legenda
      </legend>
      <div className="clear-both flex flex-col gap-4">
        {GRUPOS[mapa].map((g) => (
          <div key={g.valor}>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-tinta-500">{g.titulo}</p>
            <ul className="flex flex-col gap-3" aria-label={`Legenda: ${g.titulo.toLowerCase()}`}>
              {CAMADAS.filter((c) => c.grupo === g.valor && doMapa.includes(c.valor)).map((c) => {
                const n = contagens[c.valor];
                const id = `camada-${c.valor}`;
                return (
                  <li key={c.valor}>
                    <label className="flex cursor-pointer items-start gap-2 text-sm text-tinta-800">
                      <input type="checkbox" className="mt-0.5 h-4 w-4 flex-none accent-marca-700" aria-describedby={`${id}-def`}
                             checked={marcadas.includes(c.valor)} onChange={(e) => alternar(c.valor, e.target.checked)} />
                      <span className="mt-0.5"><Marca c={c} /></span>
                      <span className="min-w-0 flex-1 font-medium leading-snug">{c.rotulo}</span>
                      <span className={`tabular flex-none text-right text-xs ${n > 0 ? 'font-semibold text-tinta-900' : 'text-tinta-500'}`}>
                        {n > 0 ? n : c.vazio}
                      </span>
                    </label>
                    <p id={`${id}-def`} className="mt-1 pl-[3.25rem] text-xs leading-snug text-tinta-600">{c.definicao}</p>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </fieldset>
  );
}
