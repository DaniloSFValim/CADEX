import type { VistoriaIa } from './vistoriaIa';
import { CONFORMIDADE_LABEL, ordenarPrioridades, ordenarInconsistencias } from './vistoriaIa';
import { COR_MARCA, COR_TINTA, COR_CINZA } from './pdfFolha';
import { lerBrasao } from './brasao';
import { supabase } from './supabase';
export async function gerarVistoriaPdf(v: VistoriaIa, fotos: string[] = [], brasao?: string): Promise<Blob> {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const pdf = new jsPDF();
  const linhas: string[][] = [
    ['Identificação', v.id], ['Data do registro', new Date(v.criado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })],
    ['Local', v.local || 'Vinculada à licença'], ['Licença', v.licenca_id ?? 'Sem licença'],
    ['Empresa', v.empresa_nome || 'Não informada'], ['Processo SEI / Protocolo', v.processo_sei || 'Não informado'],
    ['Gravidade percebida', v.gravidade], ['GPS', v.latitude !== null && v.longitude !== null ? `${v.latitude}, ${v.longitude} (precisão ±${Math.round(v.precisao_gps ?? 0)} m)` : 'Não capturado'],
    ['Descrição do fiscal', v.descricao], ['Parecer do fiscal', v.parecer_fiscal || 'Não registrado'],
    ['Situação da IA', v.status], ['Modelo', v.modelo ?? 'Não informado'],
  ];
  if (v.relatorio) {
    const r = v.relatorio;
    linhas.push(['Conformidade', CONFORMIDADE_LABEL[r.conformidade]], ['Resumo da IA', r.resumo]);
    for (const i of ordenarInconsistencias(r.inconsistencias)) linhas.push([`Inconsistência (${i.gravidade})`, `${i.titulo}\nEvidência: ${i.evidencia}\nReferência sugerida (conferir): ${i.referencia}`]);
    for (const p of ordenarPrioridades(r.prioridades)) linhas.push([`Prioridade ${p.prioridade}`, `${p.acao}\nPrazo sugerido: ${p.prazo_sugerido}\n${p.justificativa}`]);
    linhas.push(['Limitações', r.limitacoes]);
  } else linhas.push(['Análise não concluída', v.erro || 'Aguardando análise']);
  linhas.push(['Natureza do documento', 'Relatório de apoio à fiscalização. A análise por IA não é ato oficial e depende de verificação e decisão humana.']);
  autoTable(pdf, {
    startY: 48, margin: { top: 48, bottom: 22, left: 15, right: 15 }, body: linhas,
    styles: { fontSize: 9, cellPadding: 3, overflow: 'linebreak', textColor: COR_TINTA },
    columnStyles: { 0: { cellWidth: 45, fontStyle: 'bold' } },
    didDrawPage: () => {
      if (brasao) pdf.addImage(brasao, 'PNG', 15, 10, 12, 16);
      pdf.setTextColor(...COR_MARCA).setFontSize(11).text('Prefeitura Municipal de Niterói · SECONSER', 32, 18);
      pdf.setFontSize(9).text('CADEX · Cadastro de Executores', 32, 24);
      pdf.setFontSize(14).text('Relatório de vistoria — apoio à fiscalização', 15, 36);
    },
  });
  for (let i = 0; i < fotos.length; i++) {
    const imagem = fotos[i];
    if (!imagem) continue;
    pdf.addPage();
    pdf.setTextColor(...COR_MARCA).setFontSize(12).text(`Registro fotográfico · Foto ${i + 1}`, 15, 20);
    const tamanho = pdf.getImageProperties(imagem);
    const escala = Math.min(180 / tamanho.width, 220 / tamanho.height);
    pdf.addImage(imagem, 15, 30, tamanho.width * escala, tamanho.height * escala);
    pdf.setFontSize(9).text(`Registro da vistoria: ${new Date(v.criado_em).toLocaleString('pt-BR')}`, 15, 260);
  }
  const paginas = pdf.getNumberOfPages();
  for (let n = 1; n <= paginas; n++) {
    pdf.setPage(n);
    pdf.setTextColor(...COR_CINZA).setFontSize(8).text('Apoio técnico — não substitui a decisão do fiscal.', 15, 287);
    pdf.text(`${n} / ${paginas}`, 195, 287, { align: 'right' });
  }
  return pdf.output('blob');
}
export async function baixarVistoriaPdf(v: VistoriaIa): Promise<void> {
  const fotos: string[] = [];
  for (const caminho of v.fotos) {
    const { data, error } = await supabase.storage.from('vistorias').download(caminho);
    if (error || !data) throw new Error('Não foi possível carregar todas as fotos. O PDF não foi gerado.');
    fotos.push(await new Promise<string>((resolve, reject) => {
      const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error('Falha ao ler foto.')); reader.readAsDataURL(data);
    }));
  }
  const blob = await gerarVistoriaPdf(v, fotos, await lerBrasao());
  const url = URL.createObjectURL(blob); const a = document.createElement('a');
  a.href = url; a.download = `vistoria-${v.id}.pdf`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
