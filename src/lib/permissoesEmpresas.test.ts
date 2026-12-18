import { describe, expect, it } from 'vitest';

/**
 * Trava de permissão do cadastro de empresas (auditoria de dez/2026, etapa 1).
 * No CADEX a proteção fica no banco: só o gestor da Prefeitura grava empresas.
 * Este teste lê as migrações em ordem e confere a regra que vale no fim.
 */
const migracoes = import.meta.glob('../../supabase/migrations/*.sql', {
  query: '?raw', import: 'default', eager: true,
}) as Record<string, string>;

const sqlEmOrdem = Object.keys(migracoes).sort().map((k) => migracoes[k].replace(/--.*$/gm, '').toLowerCase());

/** Última definição de cada política da tabela, considerando drops. */
function politicasDe(tabela: string): Map<string, string> {
  const vigentes = new Map<string, string>();
  const reCriar = new RegExp(`create policy\\s+"?(\\w+)"?\\s+on\\s+public\\.${tabela}\\b([\\s\\S]*?);`, 'g');
  const reDrop = new RegExp(`drop policy\\s+(?:if exists\\s+)?"?(\\w+)"?\\s+on\\s+public\\.${tabela}\\b`, 'g');
  for (const sql of sqlEmOrdem) {
    const eventos: { pos: number; nome: string; corpo?: string }[] = [];
    for (const m of sql.matchAll(reDrop)) eventos.push({ pos: m.index ?? 0, nome: m[1] });
    for (const m of sql.matchAll(reCriar)) eventos.push({ pos: m.index ?? 0, nome: m[1], corpo: m[2] });
    eventos.sort((a, b) => a.pos - b.pos);
    for (const e of eventos) {
      if (e.corpo === undefined) vigentes.delete(e.nome);
      else vigentes.set(e.nome, e.corpo);
    }
  }
  return vigentes;
}

function ultimaFuncao(nome: string): string {
  const re = new RegExp(`create or replace function public\\.${nome}\\(\\)([\\s\\S]*?)\\$\\$;`, 'g');
  let corpo = '';
  for (const sql of sqlEmOrdem) for (const m of sql.matchAll(re)) corpo = m[1];
  return corpo;
}

describe('cadastro de empresas: só o gestor da Prefeitura grava', () => {
  const politicas = politicasDe('empresas');
  const escrita = [...politicas.entries()].filter(([, corpo]) => /for\s+(insert|update|delete|all)\b/.test(corpo));

  it('existe política para incluir e alterar', () => {
    for (const op of ['insert', 'update']) {
      expect(escrita.some(([, c]) => new RegExp(`for\\s+(${op}|all)\\b`).test(c))).toBe(true);
    }
  });

  it('ninguém apaga empresa direto: exclusão só pela função do administrador', () => {
    expect(escrita.some(([, c]) => /for\s+(delete|all)\b/.test(c))).toBe(false);
  });

  it('toda política de gravação exige is_gestor()', () => {
    for (const [nome, corpo] of escrita) {
      expect(corpo, nome).toContain('public.is_gestor()');
      expect(corpo, nome).not.toMatch(/\bto\s+(anon|public)\b/);
    }
  });

  it('is_gestor() exige papel de gestor ou fiscal da SECONSER, acesso ativo e segundo fator', () => {
    const corpo = ultimaFuncao('is_gestor');
    // O fiscal faz o que o gestor faz, menos administrar o sistema; o CISP e o licenciador nunca entram.
    expect(corpo).toContain("papel in ('gestor', 'fiscal')");
    expect(corpo).not.toMatch(/cisp|licenciador/);
    expect(corpo).toContain('and ativo');
    expect(corpo).toContain('aal2');
  });
});
