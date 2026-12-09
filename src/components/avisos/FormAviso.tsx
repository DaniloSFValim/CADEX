import { useState, type FormEvent } from 'react';
import { ItemAviso } from '../BannerAvisos';
import { Button, ErrorNote, Field, inputClass } from '../ui';
import {
  LIMITE_TEXTO, LIMITE_TITULO, NIVEL_AVISO, campoDoInstante, criarAviso, editarAviso, instanteDoCampo, validarAviso,
  type AvisoPublico, type DadosAviso, type NivelAviso,
} from '../../lib/avisosPublicos';

/** Agora e daqui a 1 dia, no formato do campo datetime-local (hora de Niterói). */
function periodoPadrao() {
  const agora = new Date();
  return { inicio: campoDoInstante(agora.toISOString()), fim: campoDoInstante(new Date(agora.getTime() + 86400 * 1000).toISOString()) };
}

/** Formulário do aviso público, com pré-visualização igual ao banner. Só o gestor chega aqui. */
export function FormAviso({ aviso, onSalvo, onCancelar }: { aviso?: AvisoPublico; onSalvo: (mensagem: string) => void; onCancelar: () => void }) {
  const padrao = periodoPadrao();
  const [titulo, setTitulo] = useState(aviso?.titulo ?? '');
  const [texto, setTexto] = useState(aviso?.texto ?? '');
  const [nivel, setNivel] = useState<NivelAviso>(aviso?.nivel ?? 'informativo');
  const [inicio, setInicio] = useState(aviso ? campoDoInstante(aviso.inicio) : padrao.inicio);
  const [fim, setFim] = useState(aviso ? campoDoInstante(aviso.fim) : padrao.fim);
  const [link, setLink] = useState(aviso?.link ?? '');
  const [erro, setErro] = useState<unknown>(null);
  const [salvando, setSalvando] = useState(false);

  const dados = (): DadosAviso => ({
    titulo: titulo.trim(), texto: texto.trim(), nivel,
    inicio: inicio ? instanteDoCampo(inicio) : '', fim: fim ? instanteDoCampo(fim) : '',
    link: link.trim() || null,
  });

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const d = dados();
    const falha = validarAviso(d);
    if (falha) { setErro(new Error(falha)); return; }
    setErro(null); setSalvando(true);
    try {
      if (aviso) await editarAviso(aviso.id, d); else await criarAviso(d);
      onSalvo(aviso ? 'Aviso atualizado.' : 'Aviso publicado.');
    } catch (err) {
      setErro(err);
    } finally {
      setSalvando(false);
    }
  }

  const previa = dados();
  return (
    <form onSubmit={salvar} className="space-y-4">
      <Field label="Título" required hint={`${titulo.trim().length}/${LIMITE_TITULO} caracteres`}>
        <input className={inputClass} required maxLength={LIMITE_TITULO} value={titulo} onChange={(e) => setTitulo(e.target.value)}
               placeholder="Ex.: Interdição parcial na Av. Roberto Silveira" />
      </Field>
      <Field label="Texto" required hint={`${texto.trim().length}/${LIMITE_TEXTO} caracteres. Diga o quê, onde e o que o cidadão deve fazer.`}>
        <textarea className={inputClass} required rows={3} maxLength={LIMITE_TEXTO} value={texto} onChange={(e) => setTexto(e.target.value)} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Nível" required>
          <select className={inputClass} value={nivel} onChange={(e) => setNivel(e.target.value as NivelAviso)}>
            {(Object.keys(NIVEL_AVISO) as NivelAviso[]).map((n) => <option key={n} value={n}>{NIVEL_AVISO[n]}</option>)}
          </select>
        </Field>
        <Field label="No ar a partir de" required hint="Hora de Niterói">
          <input type="datetime-local" className={inputClass} required value={inicio} onChange={(e) => setInicio(e.target.value)} />
        </Field>
        <Field label="Sai do ar em" required hint="No máximo 90 dias depois">
          <input type="datetime-local" className={inputClass} required min={inicio || undefined} value={fim} onChange={(e) => setFim(e.target.value)} />
        </Field>
      </div>
      <Field label="Link para mais informações (opcional)" hint='Página do CADEX, começando com "/", ex.: /licenca/ABC123 ou /consulta/mapa'>
        <input className={inputClass} value={link} onChange={(e) => setLink(e.target.value)} placeholder="/consulta/mapa" />
      </Field>

      <div>
        <p className="mb-2 text-sm font-medium text-tinta-700">Como o público verá</p>
        {previa.titulo || previa.texto
          ? <ItemAviso aviso={previa} />
          : <p className="rounded-lg border border-dashed border-tinta-300 p-4 text-sm text-tinta-500">Preencha título e texto para ver o aviso.</p>}
      </div>

      <ErrorNote error={erro} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={onCancelar}>Cancelar</Button>
        <Button type="submit" disabled={salvando}>{salvando ? 'Salvando…' : aviso ? 'Salvar alterações' : 'Publicar aviso'}</Button>
      </div>
    </form>
  );
}
