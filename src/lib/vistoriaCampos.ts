export const GRAVIDADES_FISCAL = { rotina: 'Rotina', atencao: 'Atenção', emergencia: 'Emergência' } as const;
export interface CamposVistoria {
  empresa_nome: string;
  processo_sei: string;
  gravidade: keyof typeof GRAVIDADES_FISCAL;
  parecer_fiscal: string;
  latitude: number | null;
  longitude: number | null;
  precisao_gps: number | null;
  demanda: string;
  demandante: string;
  prazo_decorrido: string;
  prazo_a_vencer: string;
  resp_nome: string;
  resp_cargo: string;
  resp_matricula: string;
}
/** Limites iguais aos do banco (migração vistoria_rvc). */
export const LIMITES_RVC = { demanda: 200, demandante: 100, prazo_decorrido: 50, prazo_a_vencer: 50, resp_nome: 100, resp_cargo: 100, resp_matricula: 30 } as const;
export const DEMANDANTE_PADRAO = 'SECONSER';
export const CAMPOS_VAZIOS: CamposVistoria = {
  empresa_nome: '', processo_sei: '', gravidade: 'rotina', parecer_fiscal: '', latitude: null, longitude: null, precisao_gps: null,
  demanda: '', demandante: DEMANDANTE_PADRAO, prazo_decorrido: '', prazo_a_vencer: '', resp_nome: '', resp_cargo: '', resp_matricula: '',
};
/** Serialize only allowed inputs, even when the source is a complete database row. */
export function camposEditaveis(c: Partial<{ [K in keyof CamposVistoria]: CamposVistoria[K] | null }>): CamposVistoria {
  return {
    empresa_nome: c.empresa_nome ?? '', processo_sei: c.processo_sei ?? '',
    gravidade: c.gravidade ?? 'rotina', parecer_fiscal: c.parecer_fiscal ?? '',
    latitude: c.latitude ?? null, longitude: c.longitude ?? null, precisao_gps: c.precisao_gps ?? null,
    demanda: c.demanda ?? '', demandante: c.demandante ?? DEMANDANTE_PADRAO, prazo_decorrido: c.prazo_decorrido ?? '', prazo_a_vencer: c.prazo_a_vencer ?? '',
    resp_nome: c.resp_nome ?? '', resp_cargo: c.resp_cargo ?? '', resp_matricula: c.resp_matricula ?? '',
  };
}
export function problemaCampos(c: CamposVistoria): string | null {
  if (c.empresa_nome.length > 150 || c.processo_sei.length > 50 || c.parecer_fiscal.length > 4000) return 'Um dos campos excede o limite permitido.';
  for (const [k, max] of Object.entries(LIMITES_RVC)) if (c[k as keyof typeof LIMITES_RVC].length > max) return 'Um dos campos excede o limite permitido.';
  if (!(c.gravidade in GRAVIDADES_FISCAL)) return 'Gravidade inválida.';
  if ((c.latitude === null) !== (c.longitude === null)) return 'Informe ambas as coordenadas.';
  if (c.latitude !== null && (!Number.isFinite(c.latitude) || Math.abs(c.latitude) > 90)) return 'Latitude inválida.';
  if (c.longitude !== null && (!Number.isFinite(c.longitude) || Math.abs(c.longitude) > 180)) return 'Longitude inválida.';
  if (c.precisao_gps !== null && (!Number.isFinite(c.precisao_gps) || c.precisao_gps < 0)) return 'Precisão inválida.';
  return null;
}
/**
 * Coordenada digitada à mão: aceita vírgula ou ponto decimal ("-22,885243").
 * Vazio vira null; texto que não é número vira NaN, que `problemaCampos` recusa.
 */
export function lerCoordenada(texto: string): number | null {
  const t = texto.trim().replace(/\s+/g, '').replace(',', '.').replace(/^−/, '-');
  if (!t) return null;
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : Number.NaN;
}

/** Contorno dos 52 bairros de Niterói (public/mapa/bairros-niteroi.geojson) com cerca de 3 km de folga. */
const NITEROI = { latMin: -23.02, latMax: -22.82, lngMin: -43.17, lngMax: -42.91 } as const;
/** Aviso (não bloqueia): ponto fora de Niterói costuma ser latitude e longitude trocadas ou sinal esquecido. */
export function foraDeNiteroi(latitude: number | null, longitude: number | null): boolean {
  if (latitude === null || longitude === null || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return false;
  return latitude < NITEROI.latMin || latitude > NITEROI.latMax || longitude < NITEROI.lngMin || longitude > NITEROI.lngMax;
}

// Datas do relatório chegam como AAAA-MM-DD (coluna date): formatadas sem passar por fuso,
// senão "2026-12-08" vira 07/12 em Brasília.
const partes = (dia: string) => dia.split('-').map(Number) as [number, number, number];
const SEMANA = ['Domingo', 'Segunda-Feira', 'Terça-Feira', 'Quarta-Feira', 'Quinta-Feira', 'Sexta-Feira', 'Sábado'];
/** "08/12/2026". */
export function dataDoDia(dia: string): string {
  const [a, m, d] = partes(dia);
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${a}`;
}
/** "Terça-Feira", como no modelo do RVC. */
export function diaSemanaDoDia(dia: string): string {
  const [a, m, d] = partes(dia);
  return SEMANA[new Date(Date.UTC(a, m - 1, d)).getUTCDay()];
}
/** AAAA-MM-DD válido no calendário (recusa 31/02, por exemplo). */
export function diaValido(dia: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return false;
  const [a, m, d] = partes(dia);
  const t = new Date(Date.UTC(a, m - 1, d));
  return t.getUTCFullYear() === a && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** Relatórios feitos até 31/12/2026 (horário de Brasília) aceitam número escolhido; o banco confere o mesmo limite. */
export const LIMITE_NUMERO_EDITAVEL = new Date('2027-01-01T00:00:00-03:00');
export function numeroEditavel(criadoEm: string | Date): boolean {
  return new Date(criadoEm).getTime() < LIMITE_NUMERO_EDITAVEL.getTime();
}

export function obterGps(): Promise<Pick<CamposVistoria, 'latitude' | 'longitude' | 'precisao_gps'>> {
  if (!navigator.geolocation) return Promise.reject(new Error('Localização indisponível neste navegador.'));
  return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(
    ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude, precisao_gps: coords.accuracy }),
    (e) => reject(new Error(e.code === 1 ? 'Permita o acesso à localização ou informe o endereço manualmente.' : 'Não foi possível obter o GPS. Informe o endereço manualmente.')),
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
  ));
}
