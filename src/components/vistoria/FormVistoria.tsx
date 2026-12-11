import { useEffect, useState } from 'react';
import { Aviso } from '../Aviso';
import { Button, Card, Field, errorMessage, inputClass } from '../ui';
import {
  DESCRICAO_MAX, LOCAL_MAX, NUMERO_MAX, TIPOS_ATUAIS, TIPO_VISTORIA_LABEL, enviarVistoria, editarVistoria, linkFoto, problemaItens, type TipoVistoria, type VistoriaIa,
} from '../../lib/vistoriaIa';
import { hojeNiteroi } from '../../lib/comunicacoesPublicas';
import type { ItemFoto } from '../../lib/vistoriaFotos';
import { CamposComplementares } from './CamposComplementares';
import { GerenciadorFotos } from './GerenciadorFotos';
import { CAMPOS_VAZIOS, camposEditaveis, diaSemanaDoDia, diaValido, numeroEditavel, type CamposVistoria } from '../../lib/vistoriaCampos';

/** Em branco = null (o banco numera ou mantém); só dígitos = número; o resto vira NaN, que a validação recusa. */
const lerNumero = (t: string): number | null => (t.trim() === '' ? null : /^\d+$/.test(t.trim()) ? Number(t.trim()) : Number.NaN);

const itensSalvos = (v?: VistoriaIa): ItemFoto[] =>
  (v?.fotos ?? []).map((caminho, i) => ({ id: caminho, caminho, legenda: v?.legendas?.[i] ?? '', previa: null }));

/**
 * Tipo, local, descrição e fotos (ordenadas e legendadas) da vistoria, que formam o relatório fotográfico.
 * Com `licencaId`, a vistoria fica vinculada à licença; sem ele, serve para qualquer vistoria.
 */
export function FormVistoria({ licencaId = null, onEnviada, vistoria }: { licencaId?: string | null; onEnviada: () => void; vistoria?: VistoriaIa }) {
  const [campos, setCampos] = useState<CamposVistoria>(camposEditaveis(vistoria ?? CAMPOS_VAZIOS));
  const [tipo, setTipo] = useState<TipoVistoria | ''>(vistoria?.tipo ?? '');
  const [dataRelatorio, setDataRelatorio] = useState(vistoria?.data_relatorio ?? hojeNiteroi());
  const [numeroTexto, setNumeroTexto] = useState(vistoria?.numero != null ? String(vistoria.numero) : '');
  const [local, setLocal] = useState(vistoria?.local ?? '');
  const [descricao, setDescricao] = useState(vistoria?.descricao ?? '');
  const [itens, setItens] = useState<ItemFoto[]>(() => itensSalvos(vistoria));
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  // Tipos atuais; um relatório antigo continua mostrando o tipo que já tinha.
  const tipos: TipoVistoria[] = vistoria && !(TIPOS_ATUAIS as readonly string[]).includes(vistoria.tipo) ? [...TIPOS_ATUAIS, vistoria.tipo] : [...TIPOS_ATUAIS];
  const dataFixa = (vistoria?.emissoes ?? 0) > 0;
  const podeNumerar = numeroEditavel(vistoria?.criado_em ?? new Date());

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
    const dados = { tipo, licencaId, local, descricao, campos, dataRelatorio, numero: podeNumerar ? lerNumero(numeroTexto) : null };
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
      setTipo('');
      setDataRelatorio(hojeNiteroi());
      setNumeroTexto('');
      onEnviada();
    } catch (e) {
      setErro(errorMessage(e) || 'Não foi possível enviar a vistoria.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Card title={vistoria ? 'Editar vistoria' : 'Relatório fotográfico de vistoria (RVC)'}>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tipo de vistoria" required>
            <select className={inputClass} value={tipo} disabled={enviando} aria-label="Tipo de vistoria"
                    onChange={(e) => setTipo(e.target.value as TipoVistoria | '')}>
              <option value="" disabled>Selecione o tipo</option>
              {tipos.map((t) => (
                <option key={t} value={t}>{TIPO_VISTORIA_LABEL[t]}{(TIPOS_ATUAIS as readonly string[]).includes(t) ? '' : ' (tipo anterior)'}</option>
              ))}
            </select>
          </Field>
          <Field label="Local" required={!licencaId} hint={licencaId ? 'Opcional: ponto exato dentro dos trechos da licença.' : 'Endereço, esquina ou referência.'}>
            <input className={inputClass} value={local} maxLength={LOCAL_MAX} disabled={enviando} aria-label="Local"
                   onChange={(e) => setLocal(e.target.value)} placeholder="Ex.: Rua da Conceição, 100 — Centro" />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Data do relatório" required
                 hint={dataFixa ? 'Fixada na emissão do PDF.' : 'Pode mudar até a emissão do PDF ("Visualizar PDF").'}>
            <div className="flex items-center gap-3">
              <input type="date" className={inputClass} value={dataRelatorio} max={hojeNiteroi()} min="2020-01-01" aria-label="Data do relatório"
                     disabled={enviando || dataFixa} onChange={(e) => setDataRelatorio(e.target.value)} />
              <span className="shrink-0 text-sm text-tinta-600" aria-live="polite" data-testid="dia-semana">
                {diaValido(dataRelatorio) ? diaSemanaDoDia(dataRelatorio) : ''}
              </span>
            </div>
          </Field>
          {podeNumerar && (
            <Field label="Número do relatório"
                   hint={vistoria ? 'Editável em relatórios feitos até 31/12/2026.' : 'Em branco, o sistema numera. Editável até 31/12/2026.'}>
              <input inputMode="numeric" className={`${inputClass} tabular`} value={numeroTexto} aria-label="Número do relatório"
                     maxLength={String(NUMERO_MAX).length} disabled={enviando} placeholder={vistoria ? '' : 'Automático'}
                     onChange={(e) => setNumeroTexto(e.target.value)} />
            </Field>
          )}
        </div>
        <CamposComplementares
          campos={campos} onChange={setCampos} disabled={enviando}
          onGps={(p) => { if (!local) setLocal(`Coordenadas: ${p}`); }}
          evidencias={<>
        <Field label="Fatos verificados" required hint={`${descricao.trim().length}/${DESCRICAO_MAX} caracteres`}>
          <textarea className={`${inputClass} min-h-32`} value={descricao} maxLength={DESCRICAO_MAX} disabled={enviando}
                    onChange={(e) => setDescricao(e.target.value)}
                    placeholder="Ex.: vala aberta na calçada sem tapume; placa ausente; entulho junto ao meio-fio." />
        </Field>
        <section aria-labelledby="fotos-vistoria" className="space-y-1.5">
          <h3 id="fotos-vistoria" className="text-sm font-medium text-tinta-800">Elementos de convicção e registros fotográficos <span className="text-baixa">*</span></h3>
          <GerenciadorFotos itens={itens} onChange={setItens} disabled={enviando} />
        </section>
          </>}
        />
        {erro && <Aviso tom="erro" role="alert">{erro}</Aviso>}
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => void enviar()} disabled={enviando}>{enviando ? 'Salvando…' : vistoria ? 'Salvar alterações' : 'Registrar relatório'}</Button>
          <span className="text-xs text-tinta-500">Sem limite de fotos: o sistema distribui nas folhas quantas couberem, conforme o formato de cada foto, sempre inteiras e com o número do formulário. A distribuição exata aparece em "Visualizar PDF"; a última folha traz as informações complementares.</span>
        </div>
      </div>
    </Card>
  );
}
