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
export function obterGps(): Promise<Pick<CamposVistoria, 'latitude' | 'longitude' | 'precisao_gps'>> {
  if (!navigator.geolocation) return Promise.reject(new Error('Localização indisponível neste navegador.'));
  return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(
    ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude, precisao_gps: coords.accuracy }),
    (e) => reject(new Error(e.code === 1 ? 'Permita o acesso à localização ou informe o endereço manualmente.' : 'Não foi possível obter o GPS. Informe o endereço manualmente.')),
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
  ));
}
