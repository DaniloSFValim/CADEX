import { describe, expect, it } from 'vitest';
import { numeroProcesso, urlProcessoSei } from './sei';
import { CONSULTA_SEI } from './servicosExternos';
describe('consulta SEI sem inventar deep link', () => {
  it('preserva o número NIT registrado', () => expect(numeroProcesso(' NIT-050120/000123/2026 ')).toBe('NIT-050120/000123/2026'));
  it('preserva processo antigo sem converter a numeração', () => expect(numeroProcesso('040/12345/2024')).toBe('040/12345/2024'));
  it('abre o portal oficial sem enviar dados do processo em parâmetros fictícios', () => expect(urlProcessoSei('NIT-050120/000123/2026')).toBe(CONSULTA_SEI));
  it.each(['', null, undefined, '<script>123</script>', 'sem processo'])('não cria ação para valor inválido', (v) => expect(urlProcessoSei(v)).toBeNull());
});
