/**
 * Rodapé institucional: o sistema, o órgão responsável, a base legal e o aviso de que
 * consulta não é documento oficial. Sem créditos pessoais (decisão do gestor, 17/12/2026;
 * docs/PADROES.md §5).
 */
export function Rodape() {
  return (
    <footer className="mt-10 border-t border-line bg-surface text-tinta-500">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-6 text-sm">
        <span>
          <span className="font-semibold text-ink">CADEX NITERÓI</span>
          <span className="text-tinta-500"> · Cadastro de Executores</span>
        </span>
        <span>Prefeitura de Niterói · Secretaria Municipal de Conservação e Serviços Públicos (SECONSER)</span>
      </div>
      <div className="border-t border-tinta-100">
        <div className="mx-auto max-w-7xl space-y-1 px-4 py-4 text-xs text-tinta-500">
          <p>Base legal: Resolução Conjunta SECONSER/SEOP nº 001, de 9 de setembro de 2026.</p>
          <p>Consultas e extratos do CADEX não substituem documento oficial assinado.</p>
        </div>
      </div>
    </footer>
  );
}
