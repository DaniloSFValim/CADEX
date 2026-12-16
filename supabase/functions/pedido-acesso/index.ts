// CADEX — pedido público de acesso de empresa ao portal, com captcha próprio.
//
// O navegador não chama o banco direto: esta função confere o captcha (prova de
// trabalho, desafio.ts, sem serviço de terceiros) e só então chama
// solicitar_acesso_empresa com a chave de serviço (a função do banco não é
// executável por anon nem por authenticated desde 20261220140000). Resposta igual
// para pedido aceito ou descartado; só erros de preenchimento e de captcha são ditos.
//
//   { acao: 'desafio' }                                      → { desafio, bits, expira }
//   { cnpj, nome, cargo, email, captcha: { desafio, nonce } } → { ok: true }
//
// Sem segredo próprio: a chave do captcha é derivada da chave de serviço.
// Chamada sem login (verify_jwt = false em supabase/config.toml).
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { chaveDeDesafio, conferirSolucao, criarDesafio } from './desafio.ts';

const ORIGENS = (Deno.env.get('ORIGENS_PERMITIDAS') ?? '').split(',').map((o) => o.trim()).filter(Boolean);
const TAMANHO_MAXIMO = 4096;
const CAPTCHA_INVALIDO = 'Não foi possível confirmar a verificação contra robôs. Envie o pedido de novo.';
const INDISPONIVEL = 'Não foi possível enviar o pedido agora. Tente mais tarde.';

function cabecalhosCors(origem: string): Record<string, string> {
  const base: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
  return ORIGENS.includes(origem) ? { ...base, 'Access-Control-Allow-Origin': origem } : base;
}

const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

/** Erros do banco que podem ser mostrados: só os de preenchimento. */
const ERROS_DE_PREENCHIMENTO = [
  'Informe o CNPJ com 14 dígitos.', 'Informe o nome completo.', 'Informe o cargo.', 'Informe um e-mail válido.',
];

let chave: Promise<CryptoKey> | null = null;

Deno.serve(async (req) => {
  const cors = cabecalhosCors(req.headers.get('Origin') ?? '');
  const r = (status: number, corpo: Record<string, unknown>) =>
    new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return r(405, { erro: 'Método não permitido.' });

  const servico = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!servico) return r(503, { erro: INDISPONIVEL });
  chave ??= chaveDeDesafio(servico);

  let corpo: Record<string, unknown>;
  try {
    const bruto = await req.text();
    if (bruto.length > TAMANHO_MAXIMO) return r(413, { erro: 'Pedido grande demais.' });
    corpo = JSON.parse(bruto);
    if (!corpo || typeof corpo !== 'object') throw new Error('corpo');
  } catch {
    return r(400, { erro: 'Pedido inválido.' });
  }

  if (corpo.acao === 'desafio') return r(200, { ...(await criarDesafio(await chave)) });

  const captcha = (corpo.captcha && typeof corpo.captcha === 'object' ? corpo.captcha : {}) as Record<string, unknown>;
  const solucao = await conferirSolucao(await chave, captcha.desafio, captcha.nonce);
  if (!solucao) return r(400, { erro: CAPTCHA_INVALIDO });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, servico, { auth: { persistSession: false } });
  // Uso único: a mesma solução não serve para um segundo pedido.
  const consumido = await admin.rpc('consumir_desafio_captcha', {
    p_assinatura: solucao.assinatura, p_expira: new Date(solucao.expira * 1000).toISOString(),
  });
  if (consumido.error) {
    console.error('pedido-acesso: falha ao consumir o desafio', consumido.error.message);
    return r(500, { erro: INDISPONIVEL });
  }
  if (consumido.data !== true) return r(400, { erro: CAPTCHA_INVALIDO });

  const { error } = await admin.rpc('solicitar_acesso_empresa', {
    p_cnpj: texto(corpo.cnpj, 32), p_nome: texto(corpo.nome, 200), p_cargo: texto(corpo.cargo, 200), p_email: texto(corpo.email, 300),
  });
  if (error) {
    if (ERROS_DE_PREENCHIMENTO.includes(error.message)) return r(400, { erro: error.message });
    console.error('pedido-acesso: falha ao gravar', error.message);
    return r(500, { erro: INDISPONIVEL });
  }
  return r(200, { ok: true });
});
