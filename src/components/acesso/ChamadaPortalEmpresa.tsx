import { Link } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { PublicIcon } from '../PublicIcon';

const BASE = `inline-flex items-center justify-center gap-2 rounded-md px-4 py-2.5 text-sm font-semibold
  transition-[color,background-color,box-shadow] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-marca-600`;
const PRIMARIO = `${BASE} bg-marca-600 text-white hover:bg-marca-800`;
const SECUNDARIO = `${BASE} bg-white text-tinta-800 ring-1 ring-inset ring-tinta-400 hover:bg-tinta-50`;

/**
 * Chamada do portal das empresas na página inicial pública: a empresa inscrita
 * acha sozinha onde pedir acesso e onde entrar. Some para quem já está conectado.
 */
export function ChamadaPortalEmpresa() {
  const { session } = useAuth();
  if (session) return null;
  return (
    <section aria-labelledby="chamada-portal-titulo"
             className="mt-5 flex flex-col gap-4 rounded-lg border border-marca-200 bg-marca-50 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-md bg-marca-600 text-white">
          <PublicIcon name="company" />
        </span>
        <div>
          <h2 id="chamada-portal-titulo" className="text-base font-bold text-ink">Portal das empresas</h2>
          <p className="mt-0.5 text-sm text-tinta-700">
            Empresa inscrita no CADEX registra aqui serviços programados e emergências e acompanha o próprio cadastro.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 sm:shrink-0">
        <Link to="/empresa/acesso" className={PRIMARIO}>Pedir acesso</Link>
        <Link to="/empresa/entrar" className={SECUNDARIO}>Entrar no portal</Link>
      </div>
    </section>
  );
}
