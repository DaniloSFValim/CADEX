import { describe, expect, it } from 'vitest';
import { caminhoFoto, problemaEnvio } from './vistoriaIa';

const foto = (type = 'image/jpeg', size = 1000) => ({ type, size });

const comLicenca = (descricao: string) => ({ tipo: 'obra_licenciada' as const, licencaId: 'lic-1', local: '', descricao });

describe('relatório de vistoria: entrada do fiscal', () => {
  it('funciona sem licença, desde que informe o local', () => {
    const avulsa = { tipo: 'denuncia' as const, licencaId: null, local: '', descricao: 'Buraco aberto na calçada' };
    expect(problemaEnvio(avulsa, [foto()])).toMatch(/local da vistoria/);
    expect(problemaEnvio({ ...avulsa, local: 'Rua da Conceição, 100' }, [foto()])).toBeNull();
  });
  it('obra licenciada exige a licença', () => {
    expect(problemaEnvio({ tipo: 'obra_licenciada', licencaId: null, local: 'Rua X, 1', descricao: 'Vala aberta sem sinalização' }, [foto()])).toMatch(/precisa da licença/);
  });
  it('sem licença, a foto vai para a pasta de avulsas', () => {
    expect(caminhoFoto(null, 'image/jpeg', 'abc')).toBe('avulsas/abc.jpg');
  });
  it('exige descrição e ao menos uma foto', () => {
    expect(problemaEnvio(comLicenca('curta'), [foto()])).toMatch(/pelo menos 10/);
    expect(problemaEnvio(comLicenca('Vala aberta sem sinalização'), [])).toMatch(/pelo menos uma foto/);
    expect(problemaEnvio(comLicenca('Vala aberta sem sinalização'), [foto()])).toBeNull();
  });
  it('aceita qualquer quantidade de fotos JPG/PNG/WebP de até 8 MB', () => {
    expect(problemaEnvio(comLicenca('Vala aberta sem sinalização'), Array.from({ length: 13 }, () => foto()))).toBeNull();
    expect(problemaEnvio(comLicenca('Vala aberta sem sinalização'), [foto('image/gif')])).toMatch(/JPG, PNG ou WebP/);
    expect(problemaEnvio(comLicenca('Vala aberta sem sinalização'), [foto('image/png', 8 * 1024 * 1024 + 1)])).toMatch(/até 8 MB/);
  });
  it('exige o tipo de vistoria, data do relatório real e não futura, e número inteiro positivo', () => {
    const base = { tipo: 'drenagem' as const, licencaId: null, local: 'Rua da Conceição, 100', descricao: 'Boca de lobo entupida' };
    expect(problemaEnvio({ ...base, tipo: '' }, [foto()])).toMatch(/tipo de vistoria/);
    expect(problemaEnvio({ ...base, dataRelatorio: '2026-02-31' }, [foto()])).toMatch(/data do relatório válida/);
    expect(problemaEnvio({ ...base, dataRelatorio: '2999-01-01' }, [foto()])).toMatch(/não pode ser futura/);
    expect(problemaEnvio({ ...base, dataRelatorio: '2026-12-01', numero: 0 }, [foto()])).toMatch(/inteiro positivo/);
    expect(problemaEnvio({ ...base, numero: 12.5 }, [foto()])).toMatch(/inteiro positivo/);
    expect(problemaEnvio({ ...base, dataRelatorio: '2026-12-01', numero: 45 }, [foto()])).toBeNull();
    expect(problemaEnvio({ ...base, numero: null }, [foto()])).toBeNull();
  });
  it('guarda a foto dentro da pasta da licença, sem caracteres estranhos', () => {
    expect(caminhoFoto('lic-1', 'image/png', 'ab../c')).toBe('lic-1/abc.png');
  });
});
