import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Field, inputClass } from '../ui';
import { PublicIcon } from '../PublicIcon';
import { listarEmpresas } from '../../lib/empresas';
import { GRAVIDADES_FISCAL, LIMITES_RVC, obterGps, type CamposVistoria } from '../../lib/vistoriaCampos';
import { ultimoResponsavel } from '../../lib/vistoriaIa';
export function CamposComplementares({ campos, onChange, disabled, onGps, evidencias, antesDoDespacho }: {
  campos: CamposVistoria; onChange: (c: CamposVistoria) => void; disabled: boolean; onGps: (local: string) => void; evidencias?: ReactNode; antesDoDespacho?: ReactNode;
}) {
  const [nomes, setNomes] = useState<string[]>([]);
  const [gps, setGps] = useState(false);
  const [erro, setErro] = useState('');
  const atual = useRef(campos);
  atual.current = campos;
  // Pré-preenche o responsável técnico com o da última vistoria do fiscal (sem sobrescrever o que já foi digitado).
  useEffect(() => {
    if (campos.resp_nome) return;
    let ativo = true;
    void ultimoResponsavel().then((r) => {
      const c = atual.current;
      if (!ativo || !r || c.resp_nome) return;
      onChange({ ...c, resp_nome: r.resp_nome, resp_cargo: c.resp_cargo || r.resp_cargo, resp_matricula: c.resp_matricula || r.resp_matricula });
    }).catch(() => {});
    return () => { ativo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const texto = (k: keyof typeof LIMITES_RVC, rotulo: string, dica?: string) => (
    <Field label={rotulo}><input aria-label={rotulo} placeholder={dica} className={inputClass} disabled={disabled} maxLength={LIMITES_RVC[k]} value={campos[k]} onChange={(e) => onChange({ ...campos, [k]: e.target.value })}/></Field>
  );
  useEffect(() => { let ativo = true; void listarEmpresas().then((e) => { if (ativo) setNomes(e.map((v) => v.razao_social)); }).catch(() => {}); return () => { ativo = false; }; }, []);
  async function localizar() {
    setGps(true); setErro('');
    try { const p = await obterGps(); onChange({ ...campos, ...p }); onGps(`${p.latitude}, ${p.longitude}`); }
    catch (e) { setErro(e instanceof Error ? e.message : 'Falha no GPS.'); }
    finally { setGps(false); }
  }
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="secondary" onClick={() => void localizar()} disabled={disabled || gps}><PublicIcon name="map" />{gps ? 'Obtendo GPS…' : 'Usar minha localização'}</Button>
      {campos.latitude !== null && campos.longitude !== null && <p className="text-sm text-tinta-600">{campos.latitude.toFixed(6)}, {campos.longitude.toFixed(6)} · precisão ±{Math.round(campos.precisao_gps ?? 0)} m</p>}
      {erro && <p role="alert" className="text-sm text-tinta-700">{erro}</p>}
    </div>
    <fieldset className="grid min-w-0 gap-4 sm:grid-cols-2">
      <legend className="mb-2 text-sm font-semibold text-tinta-800">Identificação do relatório (RVC)</legend>
      <div className="sm:col-span-2">{texto('demanda', 'Demanda', 'Ex.: Solicitação de instalação de poste – Ingá')}</div>
      {texto('demandante', 'Demandante')}
      {texto('resp_nome', 'Responsável técnico')}
      {texto('resp_cargo', 'Cargo do responsável', 'Ex.: Assistente A.')}
      {texto('resp_matricula', 'Matrícula')}
      {texto('prazo_decorrido', 'Prazo decorrido', 'Opcional')}
      {texto('prazo_a_vencer', 'Prazo a vencer', 'Opcional')}
    </fieldset>
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Empresa envolvida"><input aria-label="Empresa envolvida" list="empresas-vistoria" className={inputClass} disabled={disabled} maxLength={150} value={campos.empresa_nome} onChange={(e) => onChange({ ...campos, empresa_nome: e.target.value })}/><datalist id="empresas-vistoria">{nomes.map((n) => <option key={n} value={n}/>)}</datalist></Field>
      <Field label="Processo SEI / Protocolo"><input aria-label="Processo SEI / Protocolo" className={inputClass} disabled={disabled} maxLength={50} value={campos.processo_sei} onChange={(e) => onChange({ ...campos, processo_sei: e.target.value })}/></Field>
      <Field label="Gravidade percebida"><select aria-label="Gravidade percebida" className={inputClass} disabled={disabled} value={campos.gravidade} onChange={(e) => onChange({ ...campos, gravidade: e.target.value as CamposVistoria['gravidade'] })}>{Object.entries(GRAVIDADES_FISCAL).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
    </div>
    {evidencias}
    <div className="space-y-4 border-t border-tinta-100 pt-5">
    {antesDoDespacho}
    <Field label="Despacho / parecer do fiscal"><textarea aria-label="Parecer do fiscal" placeholder="Texto do DESPACHO no relatório" className={`${inputClass} min-h-40`} disabled={disabled} maxLength={4000} value={campos.parecer_fiscal} onChange={(e) => onChange({ ...campos, parecer_fiscal: e.target.value })}/></Field>
    </div>
  </div>;
}
