export type Pendente = {
  tipo: 'cadastro_vencendo' | 'obra_prazo_vencido' | 'documento_vencendo';
  referencia_id: string;
  marco: string;
  empresa_nome: string;
  descricao: string;
  data_limite: string;
  destinatario: string;
};

function escapar(t: string): string {
  const entidades: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return t.replace(/[&<>"']/g, (c) => entidades[c] ?? c);
}

export function mensagem(p: Pendente): { assunto: string; html: string; texto: string } {
  const empresa = escapar(p.empresa_nome);
  const [ano, mes, dia] = p.data_limite.split('-');
  const data = `${dia}/${mes}/${ano}`;
  if (p.tipo === 'documento_vencendo') {
    const texto = `O documento ${p.descricao} da empresa ${p.empresa_nome} vence em ${data}. ` +
      'Providencie a renovação e encaminhe a documentação atualizada à Prefeitura de Niterói antes do vencimento, ' +
      'para manter o cadastro em dia com a Resolução Conjunta 001/2026 SECONSER/SEOP.';
    return {
      assunto: `CADEX: documento de ${p.empresa_nome} vence em ${data}`,
      texto,
      html: `<p>O documento <strong>${escapar(p.descricao)}</strong> da empresa <strong>${empresa}</strong> ` +
        `vence em <strong>${data}</strong>.</p>` +
        '<p>Providencie a renovação e encaminhe a documentação atualizada à Prefeitura de Niterói antes do vencimento, ' +
        'para manter o cadastro em dia com a Resolução Conjunta 001/2026 SECONSER/SEOP.</p>',
    };
  }
  if (p.tipo === 'cadastro_vencendo') {
    return {
      assunto: `CADEX: inscrição de ${p.empresa_nome} vence em ${data}`,
      texto: `A inscrição de ${p.empresa_nome} no CADEX vence em ${data}. ` +
        'Para continuar em dia com a Resolução Conjunta 001/2026 SECONSER/SEOP, providencie a renovação antes dessa data.',
      html: `<p>A inscrição de <strong>${empresa}</strong> no CADEX vence em <strong>${data}</strong>.</p>` +
        '<p>Para continuar em dia com a Resolução Conjunta 001/2026 SECONSER/SEOP, providencie a renovação antes dessa data.</p>' +
        `<p>${escapar(p.descricao)}</p>`,
    };
  }
  return {
    assunto: `CADEX: obra de ${p.empresa_nome} passou do fim previsto (${data})`,
    texto: `${p.descricao}, executada por ${p.empresa_nome}, passou do fim previsto em ${data} sem registro de conclusão. ` +
      'Regularize a situação junto à Prefeitura de Niterói.',
    html: `<p><strong>${escapar(p.descricao)}</strong>, executada por <strong>${empresa}</strong>, ` +
      `passou do fim previsto em <strong>${data}</strong> sem registro de conclusão.</p>` +
      '<p>Regularize a situação junto à Prefeitura de Niterói.</p>',
  };
}

// Resend reutiliza a chave em novas tentativas por 24h, sem dados pessoais em cabeçalhos.
export async function chaveEnvio(p: Pendente): Promise<string> {
  const conteudo = JSON.stringify([p.tipo, p.referencia_id, p.marco, p.destinatario]);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(conteudo));
  return `cadex-${Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('')}`;
}
