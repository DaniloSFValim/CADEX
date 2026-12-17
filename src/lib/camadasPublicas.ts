import { COR_SITUACAO } from './obras';

/**
 * Camadas da consulta pública "Obras e serviços": o que é cada coisa no mapa e na lista.
 * A legenda é o filtro: cada camada tem caixa de marcar, contagem e uma definição prática.
 * As definições seguem a Resolução Conjunta SECONSER/SEOP nº 001/2026 (licença por trecho,
 * art. 11; placa no canteiro, art. 14; manutenção rotineira por autodeclaração prévia no CADEX, art. 17;
 * emergência comunicada ao CISP e registrada depois, arts. 19 e 20) e as
 * decisões registradas em docs/DECISOES.md. Não descrevem o que a norma não diz.
 */
export type Camada = 'obras_ativas' | 'obras_encerradas' | 'programado' | 'emergencia' | 'publica';

export interface DefinicaoCamada {
  valor: Camada;
  /** Grupo da legenda: obras (licença da SECONSER) ou serviços (sem licença: autodeclaração ou emergência). */
  grupo: 'obras' | 'servicos';
  rotulo: string;
  definicao: string;
  /** Texto no lugar da contagem quando a camada está vazia. */
  vazio: string;
  cor: string;
  /** Marca da legenda, a mesma do mapa: linha cheia ou tracejada e ponto, quadrado ou triângulo. */
  marca: 'obra' | 'quadrado' | 'triangulo' | 'circulo';
}

export const CAMADAS: DefinicaoCamada[] = [
  {
    valor: 'obras_ativas', grupo: 'obras', rotulo: 'Obra licenciada em execução ou programada', cor: COR_SITUACAO.vigente, marca: 'obra',
    definicao: 'Tem licença da Prefeitura (SECONSER) para aquele trecho. A placa no local mostra o número da licença.',
    vazio: 'nenhuma no período',
  },
  {
    valor: 'obras_encerradas', grupo: 'obras', rotulo: 'Obra licenciada encerrada', cor: COR_SITUACAO.encerrada, marca: 'obra',
    definicao: 'O prazo da licença já terminou.',
    vazio: 'nenhuma no período',
  },
  {
    valor: 'publica', grupo: 'obras', rotulo: 'Obra da Prefeitura', cor: '#db2777', marca: 'circulo',
    definicao: 'Obra feita pela Prefeitura de Niterói ou por órgão dela, como a ION. É registrada pela SECONSER e não passa pelo licenciamento das empresas no CADEX.',
    vazio: 'nenhuma registrada',
  },
  {
    valor: 'programado', grupo: 'servicos', rotulo: 'Serviço programado', cor: '#eab308', marca: 'quadrado',
    definicao: 'Manutenção que a empresa registrou no CADEX antes de começar. É uma declaração da empresa, não uma licença. Aparece 15 dias antes e até 7 dias depois.',
    vazio: 'nenhum comunicado agora',
  },
  {
    valor: 'emergencia', grupo: 'servicos', rotulo: 'Emergência', cor: '#b91c1c', marca: 'triangulo',
    definicao: 'Reparo urgente: a empresa liga para o CISP (153) ao sair para o atendimento e registra no CADEX depois. Aparece por 15 dias.',
    vazio: 'nenhuma nos últimos 15 dias',
  },
];

export const TODAS_AS_CAMADAS: Camada[] = CAMADAS.map((c) => c.valor);

/**
 * Atalhos de link (?categoria=) em camadas. Os valores antigos continuam valendo, para links já
 * compartilhados: "manutencao" era o nome do serviço programado.
 */
export function camadasDaUrl(categoria: string | null): Camada[] {
  switch (categoria) {
    case 'licenciadas': return ['obras_ativas', 'obras_encerradas'];
    case 'sem_licenca': case 'publica': return ['publica'];
    case 'emergencia': return ['emergencia'];
    case 'manutencao': case 'programado': return ['programado'];
    default: return TODAS_AS_CAMADAS;
  }
}
