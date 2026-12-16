// CADEX — pedido público de acesso de empresa ao portal, com captcha.
//
// O navegador não chama mais o banco direto: esta função confere o captcha
// (Cloudflare Turnstile) e só então chama solicitar_acesso_empresa com a
// chave de serviço (a função do banco não é executável por anon nem por
// authenticated desde 20261220140000). Resposta igual para pedido aceito
// ou descartado; só erros de preenchimento e de captcha são ditos.
//
// Segredo necessário: TURNSTILE_SECRET_KEY. Sem ele a função recusa todos
// os pedidos (falha fechada): sem captcha conferido, nada entra.
// Chamada sem login (verify_jwt = false em supabase/config.toml).
import { createClient } from 'jsr:@supabase/supabase-js@2';

const ORIGENS = (Deno.env.get('ORIGENS_PERMITIDAS') ?? '').split(',').map((o) => o.trim()).filter(Boolean);
const VERIFICAR = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const TAMANHO_MAXIMO = 4096;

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

async function captchaValido(token: string, ip: string | null, segredo: string): Promise<boolean> {
  const dados = new FormData();
  dados.append('secret', segredo);
  dados.append('response', token);
  if (ip) dados.append('remoteip', ip);
  try {
    const resposta = await fetch(VERIFICAR, { method: 'POST', body: dados });
    if (!resposta.ok) return false;
    const corpo = await resposta.json() as { success?: boolean };
    return corpo.success === true;
  } catch {
    return false;
  }
}

Deno.serve(async (req) => {
  const cors = cabecalhosCors(req.headers.get('Origin') ?? '');
  const r = (status: number, corpo: Record<string, unknown>) =>
    new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return r(405, { erro: 'Método não permitido.' });

  const segredo = Deno.env.get('TURNSTILE_SECRET_KEY') ?? '';
  if (!segredo) return r(503, { erro: 'O pedido de acesso está temporariamente indisponível. Tente mais tarde.' });

  let corpo: Record<string, unknown>;
  try {
    const bruto = await req.text();
    if (bruto.length > TAMANHO_MAXIMO) return r(413, { erro: 'Pedido grande demais.' });
    corpo = JSON.parse(bruto);
  } catch {
    return r(400, { erro: 'Pedido inválido.' });
  }

  const token = texto(corpo.captcha, 2048);
  const ip = (req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || null;
  if (!token || !(await captchaValido(token, ip, segredo))) {
    return r(400, { erro: 'Não foi possível confirmar a verificação contra robôs. Faça a verificação de novo e reenvie.' });
  }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });
  const { error } = await admin.rpc('solicitar_acesso_empresa', {
    p_cnpj: texto(corpo.cnpj, 32), p_nome: texto(corpo.nome, 200), p_cargo: texto(corpo.cargo, 200), p_email: texto(corpo.email, 300),
  });
  if (error) {
    if (ERROS_DE_PREENCHIMENTO.includes(error.message)) return r(400, { erro: error.message });
    console.error('pedido-acesso: falha ao gravar', error.message);
    return r(500, { erro: 'Não foi possível enviar o pedido agora. Tente mais tarde.' });
  }
  return r(200, { ok: true });
});
