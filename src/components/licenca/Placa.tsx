import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, botaoLink } from '../ui';
import { QrCode } from '../QrCode';
import { urlPublicaLicenca, type LicencaComTrechos } from '../../lib/licencas';

export function Placa({ licenca }: { licenca: LicencaComTrechos }) {
  const url = urlPublicaLicenca(licenca.codigo_publico);
  const [copiado, setCopiado] = useState(false);
  return (
    <section className="cartao mb-10 flex flex-wrap items-center gap-6 p-5">
      <QrCode texto={url} tamanho={120} />
      <div className="min-w-0 flex-1">
        <h2 className="font-display text-xl font-bold tracking-[-0.015em] text-tinta-900">Placa do canteiro</h2>
        <p className="mt-1 max-w-xl text-sm text-tinta-600">
          O QR Code abre a página pública desta licença, onde o fiscal confere se a obra está autorizada hoje (art. 14).
        </p>
        <p className="mt-2 break-all text-xs text-tinta-500">{url}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link to={`/obras/${licenca.id}/placa`} className={botaoLink.primary}>Imprimir placa</Link>
          <a href={url} target="_blank" rel="noopener noreferrer" className={botaoLink.secondary}>Abrir página pública</a>
          <Button variant="secondary" onClick={() => {
            navigator.clipboard?.writeText(url).then(() => setCopiado(true)).catch(() => setCopiado(false));
          }}>{copiado ? 'Link copiado' : 'Copiar link'}</Button>
        </div>
      </div>
    </section>
  );
}

/** Executora ou contratante que não está no CADEX (licença anterior à Resolução). */
