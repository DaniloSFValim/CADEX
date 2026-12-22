import { Aviso } from '../components/Aviso';
import { PainelProgramacao } from '../components/programacao/painel/PainelProgramacao';
import { Titulo } from '../components/ui';
import { useAuth } from '../lib/auth';

/** Serviços e emergências registrados pelas empresas, vistos pela SECONSER e pelo CISP. */
export default function ProgramacaoPainel() {
  const { servidor } = useAuth();
  if (servidor?.papel === 'licenciador') return <Aviso tom="atencao">Os serviços das empresas são acompanhados pela SECONSER e pelo CISP.</Aviso>;
  return (
    <div className="space-y-6">
      <Titulo titulo="Serviços das empresas"
        descricao="Serviços e emergências que as empresas registraram para cada semana e as confirmações de execução que venceram." />
      <PainelProgramacao />
    </div>
  );
}
