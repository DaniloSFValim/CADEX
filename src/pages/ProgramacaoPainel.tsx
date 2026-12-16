import { Aviso } from '../components/Aviso';
import { PainelProgramacao } from '../components/programacao/painel/PainelProgramacao';
import { Titulo } from '../components/ui';
import { useAuth } from '../lib/auth';

/** Programação semanal das empresas de telecom, vista pela SECONSER e pelo CISP. */
export default function ProgramacaoPainel() {
  const { servidor } = useAuth();
  if (servidor?.papel === 'licenciador') return <Aviso tom="atencao">A programação semanal é acompanhada pela SECONSER e pelo CISP.</Aviso>;
  return (
    <div className="space-y-6">
      <Titulo titulo="Programação semanal"
        descricao="O que as empresas de telecom informaram para cada semana: quem enviou e quando, os serviços comunicados e as confirmações de execução que venceram." />
      <PainelProgramacao />
    </div>
  );
}
