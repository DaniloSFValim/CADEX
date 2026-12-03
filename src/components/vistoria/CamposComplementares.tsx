import { useEffect, useState } from 'react';
import { Button, Field, inputClass } from '../ui';
import { PublicIcon } from '../PublicIcon';
import { listarEmpresas } from '../../lib/empresas';
import { GRAVIDADES_FISCAL, obterGps, type CamposVistoria } from '../../lib/vistoriaCampos';
export function CamposComplementares({ campos, onChange, disabled, onGps }: {
  campos: CamposVistoria; onChange: (c: CamposVistoria) => void; disabled: boolean; onGps: (local: string) => void;
}) {
  const [nomes, setNomes] = useState<string[]>([]);
  const [gps, setGps] = useState(false);
  const [erro, setErro] = useState('');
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
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Empresa envolvida"><input aria-label="Empresa envolvida" list="empresas-vistoria" className={inputClass} disabled={disabled} maxLength={150} value={campos.empresa_nome} onChange={(e) => onChange({ ...campos, empresa_nome: e.target.value })}/><datalist id="empresas-vistoria">{nomes.map((n) => <option key={n} value={n}/>)}</datalist></Field>
      <Field label="Processo SEI / Protocolo"><input aria-label="Processo SEI / Protocolo" className={inputClass} disabled={disabled} maxLength={50} value={campos.processo_sei} onChange={(e) => onChange({ ...campos, processo_sei: e.target.value })}/></Field>
      <Field label="Gravidade percebida"><select aria-label="Gravidade percebida" className={inputClass} disabled={disabled} value={campos.gravidade} onChange={(e) => onChange({ ...campos, gravidade: e.target.value as CamposVistoria['gravidade'] })}>{Object.entries(GRAVIDADES_FISCAL).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
    </div>
    <Field label="Parecer do fiscal"><textarea aria-label="Parecer do fiscal" className={inputClass} disabled={disabled} maxLength={4000} value={campos.parecer_fiscal} onChange={(e) => onChange({ ...campos, parecer_fiscal: e.target.value })}/></Field>
  </div>;
}
