import { Aviso } from '../components/Aviso';
import { SolicitacoesAcesso } from '../components/acesso/SolicitacoesAcesso';
import { Titulo } from '../components/ui';
import { useAuth } from '../lib/auth';

/** Pedidos de acesso das empresas ao portal: só o gestor decide. */
export default function AcessosEmpresas() {
  const { podeEditar } = useAuth();
  if (!podeEditar) return <Aviso tom="atencao">Os pedidos de acesso das empresas são decididos só pelo gestor.</Aviso>;
  return (
    <div className="space-y-6">
      <Titulo titulo="Acessos das empresas"
        descricao="Pedidos feitos pelas empresas na página pública do portal. Cada pessoa tem a própria conta, com verificação em duas etapas." />
      <SolicitacoesAcesso />
    </div>
  );
}
