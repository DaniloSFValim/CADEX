import { chaveEnvio, mensagem, type Pendente } from './mensagem.ts';

type Registro = Pendente & { status: 'falhou' | 'enviado'; erro: string | null; enviado_em: string };

export async function entregarAlertas(
  pendentes: Pendente[],
  chave: string,
  remetente: string,
  registrar: (registro: Registro) => Promise<void>,
  requisitar: typeof fetch = fetch,
): Promise<{ enviados: number; falhas: number }> {
  let enviados = 0;
  let falhas = 0;
  for (const p of pendentes) {
    const m = mensagem(p);
    let erro: string | null = null;
    try {
      const resposta = await requisitar('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json',
          'Idempotency-Key': await chaveEnvio(p),
        },
        body: JSON.stringify({ from: remetente, to: [p.destinatario], subject: m.assunto, html: m.html, text: m.texto }),
        signal: AbortSignal.timeout(15000),
      });
      if (!resposta.ok) erro = `HTTP ${resposta.status}: ${(await resposta.text()).slice(0, 300)}`;
    } catch (e) {
      erro = String(e).slice(0, 300);
    }
    // Falha de gravação interrompe a execução; não declarar sucesso sem histórico.
    await registrar({ ...p, status: erro ? 'falhou' : 'enviado', erro, enviado_em: new Date().toISOString() });
    if (erro) falhas++; else enviados++;
  }
  return { enviados, falhas };
}
