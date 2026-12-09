import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Aviso, type TomAviso } from './Aviso';
import { linkTexto } from './ui';
import { NIVEL_AVISO, buscarAvisosNoAr, dataHoraNiteroi, type AvisoPublico, type DadosAviso } from '../lib/avisosPublicos';

const TOM: Record<AvisoPublico['nivel'], TomAviso> = { informativo: 'info', atencao: 'atencao', urgente: 'erro' };
const COR_PONTO: Record<AvisoPublico['nivel'], string> = { informativo: 'bg-marca-600', atencao: 'bg-atencao', urgente: 'bg-baixa' };

/** Tempo de cada aviso na tela antes de passar ao próximo. */
export const DURACAO_AVISO_MS = 7000;

/** Um aviso como o público vê. Também serve de pré-visualização no formulário do gestor. */
export function ItemAviso({ aviso }: { aviso: DadosAviso }) {
  return (
    <Aviso tom={TOM[aviso.nivel]} titulo={<><span className="sr-only">{NIVEL_AVISO[aviso.nivel]}: </span>{aviso.titulo}</>}>
      <p className="whitespace-pre-line">{aviso.texto}</p>
      <p className="mt-1 text-xs text-tinta-600">
        Até {aviso.fim ? dataHoraNiteroi(aviso.fim) : '—'}
        {aviso.link && <> · <Link to={aviso.link} className={linkTexto}>Saiba mais</Link></>}
      </p>
    </Aviso>
  );
}

const botao = 'grid h-8 w-8 place-items-center rounded-md text-tinta-700 ring-1 ring-inset ring-tinta-300 bg-white hover:bg-tinta-50 hover:ring-tinta-400';

/**
 * Banner da página inicial: os avisos no ar giram sozinhos, deslizando, com a barra do tempo
 * até o próximo. Para quem pede menos movimento, nada gira nem desliza (a troca vem do fim da
 * animação da barra, que o CSS desliga). Passar o mouse, focar ou tocar no botão pausa; setas
 * e arrastar trocam. Falha de rede não aparece para o público: sem aviso confirmado, nada se mostra.
 */
export default function BannerAvisos() {
  const [avisos, setAvisos] = useState<AvisoPublico[]>([]);
  const [atual, setAtual] = useState(0);
  const [direcao, setDirecao] = useState<'entra' | 'volta'>('entra');
  const [trocas, setTrocas] = useState(0);
  const [pausado, setPausado] = useState(false);
  const [emUso, setEmUso] = useState(false);
  const toque = useRef<number | null>(null);

  useEffect(() => {
    let ativo = true;
    buscarAvisosNoAr().then((a) => { if (ativo) setAvisos(a); }).catch(() => { /* banner é complementar: sem ele, a página segue */ });
    return () => { ativo = false; };
  }, []);

  if (avisos.length === 0) return null;
  const total = avisos.length;
  const varios = total > 1;
  const indice = atual % total;

  function ir(passo: number) {
    setDirecao(passo < 0 ? 'volta' : 'entra');
    setAtual((i) => (i + passo + total) % total);
    setTrocas((t) => t + 1);
  }
  function irPara(i: number) {
    if (i === indice) return;
    setDirecao(i < indice ? 'volta' : 'entra');
    setAtual(i);
    setTrocas((t) => t + 1);
  }

  const parado = pausado || emUso;
  return (
    <section aria-roledescription="carrossel" aria-label="Avisos da Prefeitura" className="mb-5"
             onMouseEnter={() => setEmUso(true)} onMouseLeave={() => setEmUso(false)}
             onFocus={() => setEmUso(true)}
             onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setEmUso(false); }}
             onTouchStart={(e) => { toque.current = e.touches[0]?.clientX ?? null; }}
             onTouchEnd={(e) => {
               const ini = toque.current; toque.current = null;
               const fim = e.changedTouches[0]?.clientX;
               if (varios && ini != null && fim != null && Math.abs(fim - ini) > 40) ir(fim < ini ? 1 : -1);
             }}>
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-tinta-600">
          <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
            <span className={`cadex-aviso-pulso absolute inset-0 rounded-full ${COR_PONTO[avisos[indice].nivel]}`} />
            <span className={`relative h-2.5 w-2.5 rounded-full ${COR_PONTO[avisos[indice].nivel]}`} />
          </span>
          Avisos da Prefeitura
          {varios && <span className="font-normal normal-case tracking-normal text-tinta-500">· {indice + 1} de {total}</span>}
        </p>
        {varios && (
          <div className="flex items-center gap-1.5">
            <button type="button" className={botao} onClick={() => ir(-1)} aria-label="Aviso anterior">
              <span aria-hidden="true" className="text-lg leading-none">‹</span>
            </button>
            <button type="button" className={botao} onClick={() => setPausado((p) => !p)}
                    aria-label={pausado ? 'Retomar a troca automática dos avisos' : 'Pausar a troca automática dos avisos'} aria-pressed={pausado}>
              {pausado
                ? <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4l13 8-13 8z" /></svg>
                : <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M6 4h4v16H6zM14 4h4v16h-4z" /></svg>}
            </button>
            <button type="button" className={botao} onClick={() => ir(1)} aria-label="Próximo aviso">
              <span aria-hidden="true" className="text-lg leading-none">›</span>
            </button>
          </div>
        )}
      </div>

      {/* Girando, o leitor de tela não é interrompido a cada troca; parado, anuncia o aviso escolhido. */}
      <div className="overflow-hidden" aria-live={varios && !parado ? 'off' : 'polite'}>
        {avisos.map((a, i) => (
          <div key={i === indice ? `${a.id}-${trocas}` : a.id} role="group" aria-roledescription="aviso"
               aria-label={varios ? `${i + 1} de ${total}` : NIVEL_AVISO[a.nivel]} hidden={i !== indice}
               className={i === indice ? `cadex-aviso-${direcao}` : undefined}>
            <ItemAviso aviso={a} />
          </div>
        ))}
      </div>

      {varios && (
        <div className="mt-2 flex items-center gap-3">
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-tinta-200" aria-hidden="true">
            <div key={`${indice}-${trocas}`} className={`cadex-aviso-tempo h-full ${COR_PONTO[avisos[indice].nivel]}`}
                 style={{ ['--cadex-aviso-duracao' as string]: `${DURACAO_AVISO_MS}ms` }}
                 data-pausado={parado ? '' : undefined}
                 onAnimationEnd={() => ir(1)} />
          </div>
          <div className="flex gap-0.5">
            {avisos.map((a, i) => (
              <button key={a.id} type="button" onClick={() => irPara(i)} aria-label={`Mostrar o aviso ${i + 1}: ${a.titulo}`}
                      aria-current={i === indice ? 'true' : undefined} className="group grid h-6 place-items-center px-0.5">
                <span className={`block h-2.5 rounded-full transition-all ${i === indice ? `w-6 ${COR_PONTO[a.nivel]}` : 'w-2.5 bg-tinta-300 group-hover:bg-tinta-500'}`} />
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
