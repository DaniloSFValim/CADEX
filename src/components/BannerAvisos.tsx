import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Aviso, type TomAviso } from './Aviso';
import { linkTexto } from './ui';
import { NIVEL_AVISO, buscarAvisosNoAr, dataHoraNiteroi, type AvisoPublico, type DadosAviso } from '../lib/avisosPublicos';

const TOM: Record<AvisoPublico['nivel'], TomAviso> = { informativo: 'info', atencao: 'atencao', urgente: 'erro' };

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

/**
 * Banner da página inicial: avisos que o gestor publicou e que estão no período.
 * Falha de rede não aparece para o público: sem aviso confirmado, não se mostra nada.
 */
export default function BannerAvisos() {
  const [avisos, setAvisos] = useState<AvisoPublico[]>([]);
  useEffect(() => {
    let ativo = true;
    buscarAvisosNoAr().then((a) => { if (ativo) setAvisos(a); }).catch(() => { /* banner é complementar: sem ele, a página segue */ });
    return () => { ativo = false; };
  }, []);
  if (avisos.length === 0) return null;
  return (
    <section aria-label="Avisos da Prefeitura" className="mb-5">
      <ul className="space-y-2">
        {avisos.map((a) => <li key={a.id}><ItemAviso aviso={a} /></li>)}
      </ul>
    </section>
  );
}
