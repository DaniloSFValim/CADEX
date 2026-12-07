// CADEX — alertas regulatórios por e-mail (Fase 2).
//
// Chamada uma vez por dia pelo agendamento (pg_cron + pg_net), nunca pelo
// navegador. Quem chama envia o cabeçalho `x-alertas-segredo` igual à
// variável ALERTAS_SEGREDO; sem ela, a função recusa tudo.
//
// O banco calcula os avisos pendentes (alertas_pendentes) e esta função só
// envia e registra. Sem RESEND_API_KEY ou ALERTAS_REMETENTE, roda em modo de
// simulação: devolve o que enviaria e não grava nada.
import { createClient } from 'jsr:@supabase/supabase-js@2';

import { mensagem, type Pendente } from './mensagem.ts';
import { entregarAlertas } from './envio.ts';

const LIMITE_POR_EXECUCAO = 200;

function iguais(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { erro: 'Método não permitido.' });

  const segredo = Deno.env.get('ALERTAS_SEGREDO') ?? '';
  const recebido = req.headers.get('x-alertas-segredo') ?? '';
  if (segredo.length < 32 || !iguais(recebido, segredo)) return json(401, { erro: 'Não autorizado.' });

  const url = Deno.env.get('SUPABASE_URL');
  const servico = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !servico) return json(503, { erro: 'Configuração do banco ausente.' });
  const banco = createClient(url, servico, {
    auth: { persistSession: false },
  });

  const { data, error } = await banco.rpc('alertas_pendentes');
  if (error) return json(500, { erro: 'Falha ao calcular alertas.', detalhe: error.message });
  const pendentes = ((data ?? []) as Pendente[]).slice(0, LIMITE_POR_EXECUCAO);

  const chave = Deno.env.get('RESEND_API_KEY');
  const remetente = Deno.env.get('ALERTAS_REMETENTE'); // ex.: CADEX Niterói <alertas@dominio.gov.br>
  if (!chave || !remetente) {
    return json(200, {
      simulacao: true,
      total: pendentes.length,
      avisos: pendentes.map((p) => ({ tipo: p.tipo, marco: p.marco, empresa: p.empresa_nome, assunto: mensagem(p).assunto })),
    });
  }

  try {
    const resultado = await entregarAlertas(pendentes, chave, remetente, async (p) => {
      const { error: erroRegistro } = await banco.from('alertas_email_envios').upsert(
        {
          tipo: p.tipo, referencia_id: p.referencia_id, marco: p.marco, destinatario: p.destinatario,
          status: p.status, erro: p.erro, enviado_em: p.enviado_em,
        },
        { onConflict: 'tipo,referencia_id,marco,destinatario' },
      );
      if (erroRegistro) throw new Error('Falha ao registrar envio.');
    });
    return json(200, { simulacao: false, ...resultado, restantes: Math.max(0, (data?.length ?? 0) - pendentes.length) });
  } catch {
    return json(500, { erro: 'Falha ao registrar os envios. Verifique o histórico antes de tentar novamente.' });
  }
});
