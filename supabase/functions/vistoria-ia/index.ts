// CADEX — vistoria assistida por IA.
//
// O fiscal (gestor com verificação em duas etapas) cria o pedido em
// `vistorias_ia` com descrição e fotos; esta função lê o pedido com o token
// de quem chamou (a RLS confirma que é gestor), compara com a licença (quando houver) usando
// um modelo de visão e grava o relatório com a chave de serviço.
//
// Provedor: OpenAI (Responses API). Segredos: OPENAI_API_KEY e, opcional,
// OPENAI_MODEL. Sem a chave, a função recusa com mensagem clara.
// O relatório é apoio ao fiscal; não substitui auto, notificação ou decisão.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const ORIGENS = (Deno.env.get('ORIGENS_PERMITIDAS') ?? '').split(',').map((o) => o.trim()).filter(Boolean);
const MODELO = Deno.env.get('OPENAI_MODEL') || 'gpt-4.1-mini';

function cabecalhosCors(origem: string): Record<string, string> {
  const base: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
  return ORIGENS.includes(origem) ? { ...base, 'Access-Control-Allow-Origin': origem } : base;
}

const ESQUEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['resumo', 'conformidade', 'inconsistencias', 'prioridades', 'limitacoes'],
  properties: {
    resumo: { type: 'string' },
    conformidade: { type: 'string', enum: ['conforme', 'conforme_com_ressalvas', 'nao_conforme', 'inconclusivo'] },
    inconsistencias: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['titulo', 'evidencia', 'referencia', 'gravidade'],
        properties: {
          titulo: { type: 'string' },
          evidencia: { type: 'string' },
          referencia: { type: 'string' },
          gravidade: { type: 'string', enum: ['alta', 'media', 'baixa'] },
        },
      },
    },
    prioridades: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['acao', 'prioridade', 'prazo_sugerido', 'justificativa'],
        properties: {
          acao: { type: 'string' },
          prioridade: { type: 'string', enum: ['imediata', 'alta', 'media', 'baixa'] },
          prazo_sugerido: { type: 'string' },
          justificativa: { type: 'string' },
        },
      },
    },
    limitacoes: { type: 'string' },
  },
};

const INSTRUCOES = `Você apoia fiscais da Prefeitura de Niterói (SECONSER) na vistoria de obras de concessionárias em vias públicas,
regidas pela Resolução Conjunta 001/2026 SECONSER/SEOP. A vistoria pode ser de qualquer tipo (obra licenciada, obra sem licença,
denúncia, rotina, pós-obra ou outra). Quando houver dados da licença, compare a descrição e as fotos com eles; sem licença,
avalie pelo tipo, pelo local informado e pelas boas práticas de obras em via pública (em obra sem licença, a ausência de
licença já é uma inconsistência a registrar).
Aponte apenas inconsistências sustentadas pelas fotos ou pela descrição: serviço diferente do autorizado, local diferente,
obra fora do período, ausência de sinalização ou proteção de pedestres, placa de identificação ausente, entulho, recomposição
de pavimento ou calçada inadequada, riscos à segurança. Cite a evidência (qual foto, numeradas a partir de 1, ou trecho da
descrição). Nunca invente fatos; se algo não for visível, diga em "limitacoes". Ordene as prioridades de ação pela urgência:
"imediata" só para risco à segurança de pessoas. O relatório é apoio e não substitui a decisão do fiscal. Responda em português do Brasil.`;

function resposta(status: number, corpo: Record<string, unknown>, cab: Record<string, string>) {
  return new Response(JSON.stringify(corpo), { status, headers: { ...cab, 'Content-Type': 'application/json' } });
}

function base64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

Deno.serve(async (req) => {
  const cors = cabecalhosCors(req.headers.get('Origin') ?? '');
  const r = (status: number, corpo: Record<string, unknown>) => resposta(status, corpo, cors);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return r(405, { erro: 'Método não permitido.' });

  const url = Deno.env.get('SUPABASE_URL')!;
  const comoQuemChamou = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  });
  const servico = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

  const { data: ehGestor } = await comoQuemChamou.rpc('is_gestor');
  if (ehGestor !== true) return r(403, { erro: 'Só a fiscalização (SECONSER) usa a vistoria assistida.' });

  let id = '';
  try {
    id = String((await req.json())?.id ?? '');
  } catch {
    return r(400, { erro: 'Pedido inválido.' });
  }
  if (!/^[0-9a-f-]{36}$/i.test(id)) return r(400, { erro: 'Pedido inválido.' });

  // Lido como quem chamou: a RLS garante acesso.
  const { data: vistoria } = await comoQuemChamou.from('vistorias_ia').select('*').eq('id', id).maybeSingle();
  if (!vistoria) return r(404, { erro: 'Vistoria não encontrada.' });
  if (vistoria.status !== 'processando') return r(409, { erro: 'Esta vistoria já foi analisada.' });

  const falhar = async (erro: string, status = 502) => {
    await servico.from('vistorias_ia').update({ status: 'falhou', erro, concluido_em: new Date().toISOString() }).eq('id', id);
    return r(status, { erro });
  };

  const chave = Deno.env.get('OPENAI_API_KEY');
  if (!chave) return falhar('Análise por IA ainda não configurada (falta a chave do provedor).', 503);

  let licenca: unknown = null;
  if (vistoria.licenca_id) {
    const { data } = await servico.from('licencas')
      .select('numero, processo_sei, tipos_obra, escopo, situacao, inicio_previsto, fim_previsto, concluida_em, setor, licenca_trechos(logradouro, bairro, referencia)')
      .eq('id', vistoria.licenca_id).maybeSingle();
    if (!data) return falhar('Licença não encontrada.', 404);
    licenca = data;
  }

  const imagens: { type: 'input_image'; image_url: string }[] = [];
  for (const caminho of vistoria.fotos as string[]) {
    const { data: arquivo, error } = await servico.storage.from('vistorias').download(caminho);
    if (error || !arquivo) return falhar('Não foi possível ler uma das fotos.');
    const tipo = arquivo.type || 'image/jpeg';
    imagens.push({ type: 'input_image', image_url: `data:${tipo};base64,${base64(new Uint8Array(await arquivo.arrayBuffer()))}` });
  }

  const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const contexto = [
    `Data da vistoria: ${hoje}`,
    `Tipo de vistoria: ${vistoria.tipo}`,
    `Local informado: ${vistoria.local ?? '(não informado)'}`,
    `Licença: ${licenca ? JSON.stringify(licenca) : '(nenhuma licença vinculada)'}`,
    '',
    `Descrição do fiscal:\n${vistoria.descricao}`,
  ].join('\n');

  let corpo: Record<string, unknown>;
  try {
    const resp = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: MODELO,
        instructions: INSTRUCOES,
        input: [{ role: 'user', content: [{ type: 'input_text', text: contexto }, ...imagens] }],
        text: { format: { type: 'json_schema', name: 'relatorio_vistoria', schema: ESQUEMA, strict: true } },
      }),
    });
    if (!resp.ok) {
      const txt = (await resp.text()).slice(0, 300);
      console.error(`OpenAI [${resp.status}]: ${txt}`);
      return falhar(resp.status === 429 ? 'Limite do provedor de IA atingido; tente mais tarde.' : `Provedor de IA recusou (${resp.status}).`);
    }
    corpo = await resp.json();
  } catch (e) {
    console.error(e);
    return falhar('Falha de comunicação com o provedor de IA.');
  }

  const saida = (corpo.output as { type: string; content?: { type: string; text?: string; refusal?: string }[] }[] | undefined)
    ?.flatMap((o) => o.content ?? []) ?? [];
  const recusa = saida.find((c) => c.type === 'refusal')?.refusal;
  const texto = saida.find((c) => c.type === 'output_text')?.text;
  if (recusa || !texto) return falhar(recusa ? 'O modelo se recusou a analisar este material.' : 'Resposta vazia do provedor.');

  let relatorio: Record<string, unknown>;
  try {
    relatorio = JSON.parse(texto);
  } catch {
    return falhar('Resposta do provedor em formato inesperado.');
  }

  await servico.from('vistorias_ia').update({
    status: 'concluida', relatorio, modelo: MODELO, concluido_em: new Date().toISOString(),
  }).eq('id', id);
  return r(200, { ok: true });
});
