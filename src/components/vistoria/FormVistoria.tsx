import { useEffect, useState } from 'react';
import { Aviso } from '../Aviso';
import { Button, Card, Field, inputClass } from '../ui';
import {
  DESCRICAO_MAX, LOCAL_MAX, TIPO_VISTORIA_LABEL, enviarVistoria, editarVistoria, linkFoto, problemaItens, type TipoVistoria, type VistoriaIa,
} from '../../lib/vistoriaIa';
import type { ItemFoto } from '../../lib/vistoriaFotos';
import { CamposComplementares } from './CamposComplementares';
import { GerenciadorFotos } from './GerenciadorFotos';
import { RascunhoDespacho } from './RascunhoDespacho';
import { CAMPOS_VAZIOS, GRAVIDADES_FISCAL, camposEditaveis, type CamposVistoria } from '../../lib/vistoriaCampos';

const TIPOS = Object.entries(TIPO_VISTORIA_LABEL) as [TipoVistoria, string][];

const itensSalvos = (v?: VistoriaIa): ItemFoto[] =>
  (v?.fotos ?? []).map((caminho, i) => ({ id: caminho, caminho, legenda: v?.legendas?.[i] ?? '', previa: null }));

/**
 * Tipo, local, descrição e fotos (ordenadas e legendadas) da vistoria; ao enviar, a análise por IA começa.
 * Com `licencaId`, a vistoria fica vinculada à licença; sem ele, serve para qualquer vistoria.
 */
export function FormVistoria({ licencaId = null, onEnviada, vistoria }: { licencaId?: string | null; onEnviada: () => void; vistoria?: VistoriaIa }) {
  const [campos, setCampos] = useState<CamposVistoria>(camposEditaveis(vistoria ?? CAMPOS_VAZIOS));
  const [tipo, setTipo] = useState<TipoVistoria>(vistoria?.tipo ?? (licencaId ? 'obra_licenciada' : 'rotina'));
  const [local, setLocal] = useState(vistoria?.local ?? '');
  const [descricao, setDescricao] = useState(vistoria?.descricao ?? '');
  const [itens, setItens] = useState<ItemFoto[]>(() => itensSalvos(vistoria));
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const tipos = licencaId ? TIPOS : TIPOS.filter(([t]) => t !== 'obra_licenciada');

  // Miniaturas das fotos já salvas (links temporários).
  useEffect(() => {
    if (!vistoria?.fotos.length) return;
    let vivo = true;
    void Promise.all(vistoria.fotos.map(linkFoto)).then((links) => {
      if (!vivo) return;
      setItens((atual) => atual.map((it) => it.caminho ? { ...it, previa: links[vistoria.fotos.indexOf(it.caminho)] ?? null } : it));
    });
    return () => { vivo = false; };
  }, [vistoria]);

  const enviar = async () => {
    const dados = { tipo, licencaId, local, descricao, campos };
    const problema = problemaItens(dados, itens);
    if (problema) { setErro(problema); return; }
    setErro(null);
    setEnviando(true);
    try {
      if (vistoria) await editarVistoria(vistoria, dados, itens); else await enviarVistoria(dados, itens);
      itens.forEach((i) => { if (i.arquivo && i.previa) URL.revokeObjectURL(i.previa); });
      setLocal('');
      setDescricao('');
      setItens([]);
      setCampos(CAMPOS_VAZIOS);
      onEnviada();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível enviar a vistoria.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Card title={vistoria ? 'Editar vistoria' : 'Nova vistoria'} icone="switchCamera">
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tipo de vistoria" required>
            <select className={inputClass} value={tipo} disabled={enviando} aria-label="Tipo de vistoria"
                    onChange={(e) => setTipo(e.target.value as TipoVistoria)}>
              {tipos.map(([t, rotulo]) => <option key={t} value={t}>{rotulo}</option>)}
            </select>
          </Field>
          <Field label="Local" required={!licencaId} hint={licencaId ? 'Opcional: ponto exato dentro dos trechos da licença.' : 'Endereço, esquina ou referência.'}>
            <input className={inputClass} value={local} maxLength={LOCAL_MAX} disabled={enviando} aria-label="Local"
                   onChange={(e) => setLocal(e.target.value)} placeholder="Ex.: Rua da Conceição, 100 — Centro" />
          </Field>
        </div>
        <Field label="O que foi observado em campo" required hint={`${descricao.trim().length}/${DESCRICAO_MAX} caracteres`}>
          <textarea className={`${inputClass} min-h-32`} value={descricao} maxLength={DESCRICAO_MAX} disabled={enviando}
                    onChange={(e) => setDescricao(e.target.value)}
                    placeholder="Ex.: vala aberta na calçada sem tapume; placa ausente; entulho junto ao meio-fio." />
        </Field>
        <section aria-labelledby="fotos-vistoria" className="space-y-1.5">
          <h3 id="fotos-vistoria" className="text-sm font-medium text-tinta-800">Fotos <span className="text-red-700">*</span></h3>
          <p className="text-xs text-tinta-500">A ordem abaixo é a ordem no PDF. Use as setas para reordenar e escreva uma legenda para cada foto.</p>
          <GerenciadorFotos itens={itens} onChange={setItens} disabled={enviando} />
        </section>
        <CamposComplementares
          campos={campos} onChange={setCampos} disabled={enviando}
          onGps={(p) => { if (!local) setLocal(`Coordenadas: ${p}`); }}
          antesDoDespacho={
            <RascunhoDespacho
              disabled={enviando} despachoAtual={campos.parecer_fiscal}
              onRascunho={(t) => setCampos((c) => ({ ...c, parecer_fiscal: t }))}
              contexto={{
                tipo: TIPO_VISTORIA_LABEL[tipo], local, demanda: campos.demanda, processo: campos.processo_sei, empresa: campos.empresa_nome,
                gravidade: GRAVIDADES_FISCAL[campos.gravidade], descricao, legendas: itens.map((i) => i.legenda.trim()),
              }}
            />
          }
        />
        {erro && <Aviso tom="erro" role="alert">{erro}</Aviso>}
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => void enviar()} disabled={enviando}>{enviando ? 'Salvando…' : vistoria ? 'Salvar alterações' : 'Enviar e analisar'}</Button>
          <span className="text-xs text-tinta-500">A análise pode levar até um minuto.</span>
        </div>
      </div>
    </Card>
  );
}
