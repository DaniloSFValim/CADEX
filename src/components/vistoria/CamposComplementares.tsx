import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Field, inputClass } from '../ui';
import { PublicIcon } from '../PublicIcon';
import { listarEmpresas } from '../../lib/empresas';
import { GRAVIDADES_FISCAL, LIMITES_RVC, foraDeNiteroi, lerCoordenada, obterGps, type CamposVistoria } from '../../lib/vistoriaCampos';
import { ultimoResponsavel } from '../../lib/vistoriaIa';
export function CamposComplementares({ campos, onChange, disabled, onGps, evidencias }: {
  campos: CamposVistoria; onChange: (c: CamposVistoria) => void; disabled: boolean; onGps: (local: string) => void; evidencias?: ReactNode;
}) {
  const [nomes, setNomes] = useState<string[]>([]);
  const [gps, setGps] = useState(false);
  const [erro, setErro] = useState('');
  // Texto das coordenadas como digitado (aceita "-22,88"); o número vai para `campos`.
  const texto6 = (n: number | null) => (n === null || !Number.isFinite(n) ? '' : n.toFixed(6));
  const [latTexto, setLatTexto] = useState(() => texto6(campos.latitude));
  const [lngTexto, setLngTexto] = useState(() => texto6(campos.longitude));
  // Formulário limpo pelo pai (após salvar): esvazia também o texto digitado.
  useEffect(() => {
    if (campos.latitude === null && lerCoordenada(latTexto) !== null) setLatTexto('');
    if (campos.longitude === null && lerCoordenada(lngTexto) !== null) setLngTexto('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campos.latitude, campos.longitude]);
  const atual = useRef(campos);
  atual.current = campos;
  // Pré-preenche o responsável pela vistoria com o da última vistoria do fiscal (sem sobrescrever o que já foi digitado).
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
    try {
      const p = await obterGps();
      onChange({ ...campos, ...p }); setLatTexto(texto6(p.latitude)); setLngTexto(texto6(p.longitude));
      onGps(`${p.latitude}, ${p.longitude}`);
    }
    catch (e) { setErro(e instanceof Error ? e.message : 'Falha no GPS.'); }
    finally { setGps(false); }
  }
  // Digitar à mão apaga a precisão: o ponto deixa de ser leitura do GPS.
  const coordenada = (eixo: 'latitude' | 'longitude', t: string) => {
    if (eixo === 'latitude') setLatTexto(t); else setLngTexto(t);
    onChange({ ...campos, [eixo]: lerCoordenada(t), precisao_gps: null });
  };
  const temPonto = campos.latitude !== null && campos.longitude !== null;
  return <div className="space-y-4">
    <fieldset className="min-w-0 space-y-2">
      <legend className="mb-2 text-sm font-semibold text-tinta-800">Coordenadas</legend>
      <div className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Field label="Latitude" hint="Ex.: -22,885243">
          <input aria-label="Latitude" inputMode="decimal" autoComplete="off" className={inputClass} disabled={disabled} maxLength={20}
                 value={latTexto} onChange={(e) => coordenada('latitude', e.target.value)} placeholder="-22,885243" />
        </Field>
        <Field label="Longitude" hint="Ex.: -43,125199">
          <input aria-label="Longitude" inputMode="decimal" autoComplete="off" className={inputClass} disabled={disabled} maxLength={20}
                 value={lngTexto} onChange={(e) => coordenada('longitude', e.target.value)} placeholder="-43,125199" />
        </Field>
        <Button variant="secondary" className="sm:mb-5" onClick={() => void localizar()} disabled={disabled || gps}><PublicIcon name="map" />{gps ? 'Obtendo GPS…' : 'Usar minha localização'}</Button>
      </div>
      {temPonto && Number.isFinite(campos.latitude) && Number.isFinite(campos.longitude) && (
        <p className="text-sm text-tinta-600">{campos.precisao_gps !== null ? `Lidas pelo GPS · precisão ±${Math.round(campos.precisao_gps)} m` : 'Informadas manualmente'}</p>
      )}
      {foraDeNiteroi(campos.latitude, campos.longitude) && (
        <p role="status" className="text-sm text-atencao">Este ponto fica fora de Niterói. Confira se a latitude e a longitude não foram trocadas e se ambas têm o sinal de menos.</p>
      )}
      {erro && <p role="alert" className="text-sm text-tinta-700">{erro}</p>}
    </fieldset>
    <fieldset className="grid min-w-0 gap-4 sm:grid-cols-2">
      <legend className="mb-2 text-sm font-semibold text-tinta-800">Identificação do relatório (RVC)</legend>
      <div className="sm:col-span-2">{texto('demanda', 'Demanda', 'Ex.: Solicitação de instalação de poste – Ingá')}</div>
      {texto('demandante', 'Demandante')}
      {texto('resp_nome', 'Responsável pela vistoria')}
      {texto('resp_cargo', 'Cargo', 'Ex.: Assistente A.')}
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
    </div>
  </div>;
}
