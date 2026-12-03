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

type Pendente = {
  tipo: 'cadastro_vencendo' | 'obra_prazo_vencido';
  referencia_id: string;
  marco: string;
  empresa_nome: string;
  descricao: string;
  data_limite: string;
  destinatario: string;
};

const LIMITE_POR_EXECUCAO = 200;

function escapar(t: string): string {
  return t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function dataBr(iso: string): string {
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}

function mensagem(p: Pendente): { assunto: string; html: string; texto: string } {
  const empresa = escapar(p.empresa_nome);
  const data = dataBr(p.data_limite);
  if (p.tipo === 'cadastro_vencendo') {
    const assunto = `CADEX: inscrição de ${p.empresa_nome} vence em ${data}`;
    const texto =
      `A inscrição de ${p.empresa_nome} no CADEX vence em ${data}. ` +
      'Para continuar em dia com a Resolução Conjunta 001/2026 SECONSER/SEOP, providencie a renovação antes dessa data.';
    return {
      assunto,
      texto,
      html: `<p>A inscrição de <strong>${empresa}</strong> no CADEX vence em <strong>${data}</strong>.</p>` +
        '<p>Para continuar em dia com a Resolução Conjunta 001/2026 SECONSER/SEOP, providencie a renovação antes dessa data.</p>' +
        `<p style="color:#555">${escapar(p.descricao)}</p>`,
    };
  }
  const assunto = `CADEX: obra de ${p.empresa_nome} passou do fim previsto (${data})`;
  const texto =
    `${p.descricao}, executada por ${p.empresa_nome}, passou do fim previsto em ${data} sem registro de conclusão. ` +
    'Regularize a situação junto à Prefeitura de Niterói.';
  return {
    assunto,
    texto,
    html: `<p><strong>${escapar(p.descricao)}</strong>, executada por <strong>${empresa}</strong>, ` +
      `passou do fim previsto em <strong>${data}</strong> sem registro de conclusão.</p>` +
      '<p>Regularize a situação junto à Prefeitura de Niterói.</p>',
  };
}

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

  const banco = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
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

  let enviados = 0;
  let falhas = 0;
  for (const p of pendentes) {
    const m = mensagem(p);
    let erro: string | null = null;
    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: remetente, to: [p.destinatario], subject: m.assunto, html: m.html, text: m.texto }),
      });
      if (!r.ok) erro = `HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`;
    } catch (e) {
      erro = String(e).slice(0, 300);
    }
    erro ? falhas++ : enviados++;
    // Falha fica registrada e é tentada de novo na próxima execução.
    await banco.from('alertas_email_envios').upsert(
      {
        tipo: p.tipo, referencia_id: p.referencia_id, marco: p.marco, destinatario: p.destinatario,
        status: erro ? 'falhou' : 'enviado', erro, enviado_em: new Date().toISOString(),
      },
      { onConflict: 'tipo,referencia_id,marco,destinatario' },
    );
  }
  return json(200, { simulacao: false, enviados, falhas, restantes: Math.max(0, (data?.length ?? 0) - pendentes.length) });
});
