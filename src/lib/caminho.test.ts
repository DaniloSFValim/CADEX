import { describe, expect, it } from 'vitest';
import { caminhoTexto, lerCaminho, metrosCaminho, textoDistancia } from './caminho';

describe('lerCaminho', () => {
  it('lê um ponto por linha, como o Google Maps copia, e ignora linhas vazias', () => {
    expect(lerCaminho('-22.930560, -43.075163\n\n-22.930800, -43.074900\n')).toEqual({
      pontos: [[-43.075163, -22.93056], [-43.0749, -22.9308]], invalida: null,
    });
  });
  it('aponta a primeira linha que não é coordenada de Niterói', () => {
    expect(lerCaminho('-22.930560, -43.075163\nRua A').invalida).toBe('Rua A');
  });
  it('volta ao mesmo texto que a tela grava', () => {
    expect(caminhoTexto(lerCaminho('-22.930560, -43.075163\n-22.930800, -43.074900').pontos))
      .toBe('-22.930560, -43.075163\n-22.930800, -43.074900');
  });
});

describe('metrosCaminho', () => {
  it('soma os trechos: 0,001° de latitude são cerca de 111 m', () => {
    expect(metrosCaminho([[-43.1, -22.9], [-43.1, -22.901], [-43.1, -22.902]])).toBe(222);
  });
  it('um ponto só tem comprimento zero', () => {
    expect(metrosCaminho([[-43.1, -22.9]])).toBe(0);
  });
});

describe('textoDistancia', () => {
  it('usa metros até 1 km e quilômetros com uma casa depois', () => {
    expect(textoDistancia(85)).toBe('85 m');
    expect(textoDistancia(12557)).toBe('12,6 km');
  });
});
