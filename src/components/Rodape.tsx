
const DOI = '10.5281/zenodo.23546537';

/**
 * Rodapé no desenho do NETRANK RJ (branco, fio no topo): o que é o sistema,
 * quem o mantém e de onde vem a citação.
 */
export function Rodape() {
  // Links dentro de um parágrafo precisam de sublinhado fixo, não só cor (WCAG).
  const linkNoTexto = 'text-marca-600 underline underline-offset-4';
  return (
    <footer className="mt-10 border-t border-line bg-surface text-tinta-500">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-6 text-sm">
        <span className="font-semibold text-ink">CADEX NITERÓI</span>
        <span>Prefeitura de Niterói · SECONSER</span>
      </div>
      <div className="border-t border-tinta-100">
        <div className="mx-auto max-w-7xl space-y-1 px-4 py-4 text-xs text-tinta-400">
          {/* docs/PADROES.md §5: o rodapé diz que o sistema é independente. A frase sobre documentos
              repete o que a ficha da licença e o extrato público já dizem. */}
          <p>
            Sistema de desenvolvimento independente, com uso do brasão de Niterói autorizado pela Prefeitura.
            Consultas e extratos do CADEX não substituem documento oficial assinado.
          </p>
          <p>
            Desenvolvido por <span className="text-tinta-600">Danilo Valim</span> (UFRRJ), ORCID{' '}
            <a href="https://orcid.org/0009-0009-7250-6151" target="_blank" rel="noopener noreferrer" className={linkNoTexto}>0009-0009-7250-6151</a>.
            Código sob AGPL-3.0; documentação e dados sob CC BY 4.0.
          </p>
          <p>
            Registro citável no Zenodo, DOI{' '}
            <a href={`https://doi.org/${DOI}`} target="_blank" rel="noopener noreferrer" className={linkNoTexto}>{DOI}</a>.
          </p>
          <p>© {new Date().getFullYear()} Danilo Valim.</p>
        </div>
      </div>
    </footer>
  );
}
