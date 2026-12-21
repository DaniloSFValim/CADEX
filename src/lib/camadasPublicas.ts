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
    definicao: 'Licença da SECONSER para o trecho; o número está na placa da obra.',
    vazio: 'nenhuma no período',
  },
  {
    valor: 'obras_encerradas', grupo: 'obras', rotulo: 'Obra licenciada encerrada', cor: COR_SITUACAO.encerrada, marca: 'obra',
    definicao: 'O prazo da licença já terminou.',
    vazio: 'nenhuma no período',
  },
  {
    valor: 'publica', grupo: 'obras', rotulo: 'Obra da Prefeitura', cor: '#db2777', marca: 'circulo',
    definicao: 'Feita pela Prefeitura ou por órgão dela, como a ION; registrada pela SECONSER, sem licença de empresa.',
    vazio: 'nenhuma registrada',
  },
  {
    valor: 'programado', grupo: 'servicos', rotulo: 'Serviço programado', cor: '#eab308', marca: 'quadrado',
    definicao: 'Manutenção que a empresa registrou no CADEX antes de começar; não é licença. No mapa de 15 dias antes até o dia seguinte ao fim.',
    vazio: 'nenhum comunicado agora',
  },
  {
    valor: 'emergencia', grupo: 'servicos', rotulo: 'Emergência', cor: '#b91c1c', marca: 'triangulo',
    definicao: 'Reparo urgente avisado ao CISP (153) na saída da equipe e registrado no CADEX depois. Fica 24 horas no mapa após o registro.',
    vazio: 'nenhuma registrada nas últimas 24 horas',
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

/**
 * Os dois mapas da consulta pública. O principal é o dos serviços nas vias, porque o CADEX nasceu
 * para controlar quem trabalha nelas: a empresa só pode executar estando inscrita e com o serviço
 * registrado antes (manutenção, art. 17) ou comunicado ao CISP (emergência, art. 19). Ele mostra só
 * serviços programados e emergências; obras licenciadas e da Prefeitura ficam no mapa de obras, com o
 * período e as encerradas (decisão do gestor em 17/12/2026, ao ver obras no mapa de serviços).
 */
export type MapaPublico = 'servicos' | 'obras';

export interface DefinicaoMapa {
  valor: MapaPublico;
  /** Texto do botão de troca e título da tela cheia. */
  rotulo: string;
  descricao: string;
  camadas: Camada[];
}

export const MAPAS: Record<MapaPublico, DefinicaoMapa> = {
  servicos: {
    valor: 'servicos', rotulo: 'Serviços nas vias',
    descricao: 'Empresas só podem trabalhar nas vias de Niterói inscritas no CADEX e com o serviço registrado antes ou, na emergência, comunicado ao CISP (153).',
    camadas: ['programado', 'emergencia'],
  },
  obras: {
    valor: 'obras', rotulo: 'Obras',
    descricao: 'Obras nas vias precisam de licença da Prefeitura (SECONSER). O período mostra também as encerradas.',
    camadas: ['obras_ativas', 'obras_encerradas', 'publica'],
  },
};

export const ORDEM_MAPAS: MapaPublico[] = ['servicos', 'obras'];

/**
 * Qual mapa o endereço abre. ?mapa= manda; sem ele, links de obra (?obra=, ?periodo=, ?categoria= de
 * obras) abrem o de obras, como antes da separação; o resto abre o de serviços.
 */
export function mapaDaUrl(params: URLSearchParams): MapaPublico {
  const m = params.get('mapa');
  if (m === 'servicos' || m === 'obras') return m;
  if (params.has('obra') || params.has('periodo')) return 'obras';
  const categoria = params.get('categoria');
  if (categoria === 'licenciadas' || categoria === 'sem_licenca' || categoria === 'publica') return 'obras';
  return 'servicos';
}

/** Camadas marcadas ao abrir um mapa: as do atalho ?categoria= que existem nele, ou todas as dele. */
export function camadasIniciais(mapa: MapaPublico, categoria: string | null): Camada[] {
  const doMapa = MAPAS[mapa].camadas;
  const daUrl = camadasDaUrl(categoria);
  const escolhidas = doMapa.filter((c) => daUrl.includes(c));
  return escolhidas.length > 0 ? escolhidas : doMapa;
}
