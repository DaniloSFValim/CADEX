import { CAMADAS, type Camada } from './camadasPublicas';
import { ROTULO_COMUNICACAO, quandoServico, type ComunicacaoPublica } from './comunicacoesPublicas';
import { dataBR, type IntervencaoPublica } from './intervencoesPublicas';
import type { ItemLista } from './listaPublica';
import { COR_SITUACAO, SITUACAO_PUBLICA_LABEL, type ObraPublica } from './obras';

/** Empresa do cartão: nome para mostrar e, se houver, o código CADEX que liga à ficha pública. */
export type EmpresaDoItem = (nome: string | null | undefined, codigo?: string | null) => ItemLista['empresa'];

const COR = Object.fromEntries(CAMADAS.map((c) => [c.valor, c.cor])) as Record<Camada, string>;

/** "dd/mm/aaaa a dd/mm/aaaa", com travessão na data que falta. */
export function periodoItem(inicio: string | null, fim: string | null): string {
  if (!inicio && !fim) return 'Sem período informado';
  return `${inicio ? dataBR(inicio.slice(0, 10)) : '—'} a ${fim ? dataBR(fim.slice(0, 10)) : '—'}`;
}

export function itemDeComunicacao(c: ComunicacaoPublica, empresa: EmpresaDoItem): ItemLista {
  return {
    chave: `c-${c.id}`, camada: c.tipo,
    categoria: c.tipo_servico ? `${ROTULO_COMUNICACAO[c.tipo]} · ${c.tipo_servico}` : ROTULO_COMUNICACAO[c.tipo], cor: COR[c.tipo],
    local: c.local_servico, descricao: c.descricao, empresa: empresa(c.razao_social, c.codigo_cadex),
    meta: c.tipo === 'emergencia' && c.ocorrido_em ? `Ocorrida em ${quandoServico(c)}` : quandoServico(c),
    mapa: `/consulta/mapa?categoria=${c.tipo}`,
    inicio: c.inicio_previsto, fim: c.fim_previsto,
    alvo: { tipo: 'servico', id: c.id },
  };
}

export function itemDeObra(o: ObraPublica, empresa: EmpresaDoItem): ItemLista {
  return {
    chave: `o-${o.codigo}`, camada: o.situacao === 'encerrada' ? 'obras_encerradas' : 'obras_ativas',
    categoria: `Obra licenciada · ${SITUACAO_PUBLICA_LABEL[o.situacao].toLowerCase()}`, cor: COR_SITUACAO[o.situacao],
    local: o.trechos[0]?.logradouro ?? 'Local não informado', descricao: o.escopo, empresa: empresa(o.executora),
    meta: `Licença ${o.numero} · ${periodoItem(o.inicio_previsto, o.fim_previsto)}`,
    mapa: `/consulta/mapa?obra=${encodeURIComponent(o.codigo)}`, licenca: `/licenca/${o.codigo}`,
    inicio: o.inicio_previsto, fim: o.fim_previsto,
    alvo: { tipo: 'obra', id: o.codigo },
  };
}

export function itemDeIntervencao(i: IntervencaoPublica, empresa: EmpresaDoItem): ItemLista {
  return {
    chave: `i-${i.id}`, camada: 'publica', categoria: 'Obra da Prefeitura', cor: COR.publica,
    local: [i.logradouro, i.bairro].filter(Boolean).join(', '), descricao: i.escopo, empresa: empresa(i.executora),
    meta: periodoItem(i.inicio_previsto, i.fim_previsto), mapa: '/consulta/mapa?mapa=obras&categoria=publica',
    inicio: i.inicio_previsto, fim: i.fim_previsto,
    alvo: { tipo: 'publica', id: i.id },
  };
}

/** Sem acento e em minúsculas, para a busca por rua achar "Moreira Cesar" em "Rua Moreira César". */
export function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}
