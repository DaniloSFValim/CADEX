import { describe, expect, it } from 'vitest';
import { bloquearWorker } from './pwa';
describe('isolamento do cache PWA', () => {
  it('permite a produção oficial', () => expect(bloquearWorker('cadex-niteroi.vercel.app', true, false, '')).toBe(false));
  it('permite domínio próprio, mesmo com label parecido com preview', () => expect(bloquearWorker('preview-v2--cadex.exemplo.gov.br', true, false, '')).toBe(false));
  it('bloqueia desenvolvimento', () => expect(bloquearWorker('localhost', false, false, '')).toBe(true));
  it('bloqueia iframe', () => expect(bloquearWorker('cadex-niteroi.vercel.app', true, true, '')).toBe(true));
  it('respeita desligamento explícito', () => expect(bloquearWorker('cadex-niteroi.vercel.app', true, false, '?sw=off')).toBe(true));
  it.each(['id-preview--abc.lovable.app', 'preview-2--abc.gpt-eng.com', 'project--abc-dev.lovable.app', 'lovableproject.com', 'x.lovableproject-dev.com', 'x.beta.lovable.dev', 'cadex-pr351-danilo.vercel.app'])('bloqueia %s', (host) => expect(bloquearWorker(host, true, false, '')).toBe(true));
});
