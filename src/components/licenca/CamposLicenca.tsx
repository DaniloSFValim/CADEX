import { Field, inputClass } from '../ui';
import { formatCnpj, formatCpf, onlyDigits } from '../../lib/cnpj';
import { coordenadaTexto } from '../../lib/licencas';

export function CoordField({ label, valor, lida, ro, required, onChange }: {
  label: string; valor: string; lida: { lat: number; lng: number } | null; ro: boolean; required?: boolean;
  onChange: (v: string) => void;
}) {
  const hint = !valor.trim() ? (required ? 'Latitude, longitude.' : 'Opcional.')
    : lida ? `Lida: ${coordenadaTexto(lida.lat, lida.lng)}` : 'Não reconhecida ou fora de Niterói.';
  return (
    <Field label={label} required={required} className="sm:col-span-2" hint={hint}>
      <input className={`${inputClass} tabular ${valor.trim() && !lida ? 'border-baixa!' : ''}`} disabled={ro}
             value={valor} placeholder="-22.895000, -43.123000" onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

/**
 * Aviso de coordenação (nunca bloqueia): outras obras a até 15 m, no mesmo
 * período (vigente) ou ainda na garantia da recomposição. Inspirado no
 * Street Manager/811 — evitar abrir a mesma via duas vezes.
 */
export function SemCadastro({ quem, ro, razao, cnpj, donoImovel, onRazao, onCnpj }: {
  quem: 'executora' | 'contratante'; ro: boolean; razao: string; cnpj: string; donoImovel?: boolean;
  onRazao: (v: string) => void; onCnpj: (v: string) => void;
}) {
  return (
    <div className="grid gap-4 rounded-sm border border-dashed border-tinta-300 p-4 sm:col-span-2 sm:grid-cols-[1fr_220px]">
      {donoImovel ? (
        <Field label="Nome ou razão social do dono do imóvel" required
               hint="Pessoa física (CPF): o nome não aparece nas páginas públicas.">
          <input className={inputClass} required disabled={ro} value={razao} onChange={(e) => onRazao(e.target.value)} />
        </Field>
      ) : (
        <Field label={`Razão social da ${quem}`} required hint="Não entra no cadastro nem na consulta pública de empresas.">
          <input className={inputClass} required disabled={ro} value={razao} onChange={(e) => onRazao(e.target.value)} />
        </Field>
      )}
      <Field label={donoImovel ? 'CPF ou CNPJ' : 'CNPJ'} required={donoImovel} hint={donoImovel ? undefined : 'Se constar no processo.'}>
        <input className={`${inputClass} tabular`} disabled={ro} value={cnpj} inputMode="numeric" required={donoImovel}
               onChange={(e) => onCnpj(donoImovel && onlyDigits(e.target.value).length <= 11
                 ? formatCpf(e.target.value) : formatCnpj(e.target.value))} />
      </Field>
    </div>
  );
}
