import { useState } from 'react';
import { Button, ErrorNote, Field, inputClass } from '../ui';
import { formatCnpj, isValidCnpj, onlyDigits } from '../../lib/cnpj';
import { buscarCep, cepValido, formatCep } from '../../lib/cep';
import { formatTelefone } from '../../lib/telefone';
import { SETORES, SETOR_LABEL, nomeEmpresa, type Empresa, type EmpresaInput, type Setor } from '../../lib/empresas';

export function EmpresaForm({
  inicial, editando, somenteLeitura, empresas, onSubmit,
}: {
  inicial: EmpresaInput;
  editando: boolean;
  somenteLeitura: boolean;
  empresas: Empresa[];
  onSubmit: (input: EmpresaInput, contratantes: string[]) => Promise<void>;
}) {
  const [v, setV] = useState<EmpresaInput>(inicial);
  const [contratantes, setContratantes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [salvo, setSalvo] = useState(false);
  // Empresa já cadastrada abre só para leitura; "Editar dados" libera os campos.
  const [aberto, setAberto] = useState(!editando);
  const travado = somenteLeitura || !aberto;

  const set = <K extends keyof EmpresaInput>(k: K, val: EmpresaInput[K]) => {
    setSalvo(false);
    setV((s) => ({ ...s, [k]: val }));
  };
  const text = (k: keyof EmpresaInput) => ({
    value: (v[k] as string | null) ?? '',
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(k, e.target.value as never),
  });

  // CEP preenche logradouro, bairro, cidade e UF; número e complemento continuam à mão.
  const preencherPeloCep = async (cep: string) => {
    if (!cepValido(cep)) return;
    try {
      const end = await buscarCep(cep);
      if (!end) { setError('CEP não encontrado. Preencha o endereço à mão.'); return; }
      setSalvo(false);
      setV((s) => ({
        ...s,
        logradouro: end.logradouro || s.logradouro, bairro: end.bairro || s.bairro,
        cidade: end.cidade || s.cidade, uf: end.uf || s.uf,
      }));
    } catch { /* Sem rede, o endereço é preenchido à mão. */ }
  };

  const cnpjCompleto = onlyDigits(v.cnpj).length === 14;
  const cnpjRuim = cnpjCompleto && !isValidCnpj(v.cnpj);

  return (
    <form
      className="contents"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null); setSalvo(false);
        if (!editando && !isValidCnpj(v.cnpj)) { setError('CNPJ inválido.'); return; }
        if (v.tipo === 'terceirizada' && v.setores.length === 0) {
          setError('Marque ao menos um setor em que a terceirizada atua.'); return;
        }
        // Em telecom a terceirizada sempre tem contratante (art. 2º, III). Nos
        // outros setores pode trabalhar para particulares (ex.: drenagem).
        if (!editando && v.tipo === 'terceirizada' && v.setores.includes('telecom') && contratantes.length === 0) {
          setError('Terceirizada de telecomunicações: marque ao menos uma empresa que a contrata.'); return;
        }
        setBusy(true);
        try { await onSubmit(v, contratantes); setSalvo(true); if (editando) setAberto(false); }
        catch (err) { setError(err); }
        finally { setBusy(false); }
      }}
    >
      {editando && !somenteLeitura && !aberto && (
        <div className="mb-4 flex flex-wrap items-center justify-end gap-3">
          {salvo && <span className="text-sm text-alta">Alterações salvas.</span>}
          <Button variant="secondary" onClick={() => { setSalvo(false); setAberto(true); }}>Editar dados</Button>
        </div>
      )}
      <fieldset disabled={travado} className="grid gap-4 sm:grid-cols-6">
      <Field label="CNPJ" required className="sm:col-span-2"
             hint={editando ? 'Não pode ser alterado.' : undefined}>
        <input id="cnpj" className={inputClass} required disabled={editando} inputMode="numeric"
               placeholder="00.000.000/0000-00" value={v.cnpj}
               onChange={(e) => set('cnpj', formatCnpj(e.target.value))} />
        {cnpjRuim && <p className="mt-1 text-xs text-baixa">Dígito verificador não confere.</p>}
      </Field>
      <Field label="Razão social" required className="sm:col-span-4">
        <input id="razao" className={inputClass} required {...text('razao_social')} />
      </Field>
      <Field label="Nome fantasia" className="sm:col-span-3">
        <input id="fantasia" className={inputClass} {...text('nome_fantasia')} />
      </Field>
      <Field label="Tipo" required className="sm:col-span-3"
             hint={editando ? 'Não pode ser alterado.'
               : v.tipo === 'construtora' ? 'Pessoa jurídica que constrói imóveis, com licença de obra da Prefeitura. Empreiteira de rede é terceirizada.'
               : undefined}>
        <select id="tipo" className={inputClass} value={v.tipo} disabled={editando}
                onChange={(e) => {
                  const t = e.target.value as EmpresaInput['tipo'];
                  set('tipo', t);
                  if (t === 'terceirizada') set('executa_obras', false);
                  set('setores', t === 'operadora' || t === 'detentora' ? ['telecom'] : t === 'construtora' ? ['construcao']
                    : t === 'concessionaria' ? ['gas'] : []);
                }}>
          <option value="operadora">Operadora de telecomunicações</option>
          <option value="detentora">Detentora (infraestrutura compartilhada, sem outorga)</option>
          <option value="concessionaria">Concessionária (gás ou saneamento)</option>
          <option value="construtora">Construtora</option>
          <option value="terceirizada">Terceirizada</option>
        </select>
      </Field>
      {v.tipo !== 'terceirizada' && (
        <label className="flex items-start gap-2 text-sm text-tinta-800 sm:col-span-6">
          <input type="checkbox" className="mt-0.5" checked={v.executa_obras}
                 onChange={(e) => set('executa_obras', e.target.checked)} />
          <span>
            Esta empresa também executa obras ou serviços por conta própria.
            <span className="mt-0.5 block text-xs text-tinta-500">
              Habilita, no registro da licença, escolher a própria empresa como executora, sem terceirizada.
            </span>
          </span>
        </label>
      )}
      {v.tipo === 'concessionaria' && (
        <Field label="Setor" required className="sm:col-span-3"
               hint={editando ? 'Faz parte do código CADEX: não pode ser alterado.' : undefined}>
          <select className={inputClass} value={v.setores[0] ?? 'gas'} disabled={editando}
                  onChange={(e) => set('setores', [e.target.value as Setor])}>
            <option value="gas">Gás</option>
            <option value="saneamento">Saneamento</option>
          </select>
        </Field>
      )}
      {v.tipo === 'terceirizada' && (
        <fieldset className="sm:col-span-6">
          <legend className="text-sm font-medium text-tinta-700">
            Setores em que atua<span className="ml-0.5 text-baixa" aria-hidden>*</span>
          </legend>
          <div className="mt-1 flex flex-wrap gap-x-5 gap-y-2">
            {SETORES.map((st) => (
              <label key={st} className="flex items-center gap-2 text-sm text-tinta-700">
                <input type="checkbox" checked={v.setores.includes(st)}
                       onChange={(e) => set('setores', e.target.checked
                         ? SETORES.filter((x) => x === st || v.setores.includes(x))
                         : v.setores.filter((x) => x !== st))} />
                {SETOR_LABEL[st]}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {!editando && v.tipo === 'terceirizada' && (
        <fieldset className="sm:col-span-6">
          <legend className="text-sm font-medium text-tinta-700">
            Contratada por
            {v.setores.includes('telecom') && <span className="ml-0.5 text-baixa" aria-hidden>*</span>}
          </legend>
          <p className="text-xs text-tinta-500">
            Operadoras, concessionárias, construtoras e, em caso de subcontratação, terceirizadas.
            Obrigatório em telecomunicações; nos outros setores, só se houver.
          </p>
          {empresas.length === 0
            ? <p className="mt-1 text-xs text-tinta-500">Nenhuma empresa cadastrada ainda. Cadastre a contratante primeiro.</p>
            : (['operadora', 'concessionaria', 'construtora', 'terceirizada'] as const).map((t) => {
                const grupo = empresas.filter((o) => o.tipo === t);
                if (grupo.length === 0) return null;
                return (
                  <div key={t} className="mt-2">
                    <div className="text-sm font-semibold text-tinta-700">
                      {{ operadora: 'Operadoras', concessionaria: 'Concessionárias', construtora: 'Construtoras',
                         terceirizada: 'Terceirizadas (subcontratação)' }[t]}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-5 gap-y-2">
                      {grupo.map((o) => (
                        <label key={o.id} className="flex items-center gap-2 text-sm text-tinta-700">
                          <input type="checkbox" checked={contratantes.includes(o.id)}
                                 onChange={(e) => setContratantes((c) =>
                                   e.target.checked ? [...c, o.id] : c.filter((x) => x !== o.id))} />
                          {nomeEmpresa(o)}
                        </label>
                      ))}
                    </div>
                  </div>
                );
              })}
        </fieldset>
      )}

      <Field label="E-mail" required className="sm:col-span-3">
        <input id="email" type="email" className={inputClass} required {...text('email')} />
      </Field>
      <Field label="Telefone" className="sm:col-span-3">
        <input id="telefone" className={inputClass} {...text('telefone')} onChange={(e) => set('telefone', formatTelefone(e.target.value))} />
      </Field>

      <Field label="CEP" className="sm:col-span-2" hint="Preenche o endereço.">
        <input id="cep" className={inputClass} inputMode="numeric" placeholder="00000-000" value={v.cep ?? ''}
               onChange={(e) => set('cep', formatCep(e.target.value))}
               onBlur={(e) => void preencherPeloCep(e.target.value)} />
      </Field>
      <Field label="Logradouro" className="sm:col-span-3">
        <input id="logradouro" className={inputClass} {...text('logradouro')} />
      </Field>
      <Field label="Número" className="sm:col-span-1">
        <input id="numero" className={inputClass} {...text('numero')} />
      </Field>
      <Field label="Complemento" className="sm:col-span-2">
        <input id="complemento" className={inputClass} {...text('complemento')} />
      </Field>
      <Field label="Bairro" className="sm:col-span-2">
        <input id="bairro" className={inputClass} {...text('bairro')} />
      </Field>
      <Field label="Cidade" className="sm:col-span-1">
        <input id="cidade" className={inputClass} {...text('cidade')} />
      </Field>
      <Field label="UF" className="sm:col-span-1">
        <input id="uf" className={inputClass} maxLength={2} value={v.uf ?? ''}
               onChange={(e) => set('uf', e.target.value.toUpperCase())} />
      </Field>

      <Field label="Representante legal" className="sm:col-span-6"
             hint="Nome de quem representa a empresa. Entra na relação oficial de executores.">
        <input id="representante" className={inputClass} {...text('representante')} />
      </Field>

      <Field label="Observações" className="sm:col-span-6">
        <textarea id="observacoes" rows={2} className={inputClass} {...text('observacoes')} />
      </Field>

      </fieldset>
      {!travado && (
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={busy}>
            {busy ? 'Salvando…' : editando ? 'Salvar alterações' : 'Cadastrar empresa'}
          </Button>
          {editando && (
            <Button variant="secondary" disabled={busy}
                    onClick={() => { setV(inicial); setError(null); setAberto(false); }}>
              Cancelar
            </Button>
          )}
        </div>
      )}
      <div className="mt-3"><ErrorNote error={error} /></div>
    </form>
  );
}
