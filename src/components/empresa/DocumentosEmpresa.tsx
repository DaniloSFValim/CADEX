import { dataBR } from './datas';
import { AvisoFlutuante } from '../AvisoFlutuante';
import { useEffect, useState } from 'react';
import { Badge, Button, Card, ErrorNote, Spinner, inputClass, type Tom } from '../ui';
import { ESTADO_LABEL, tiposDaEmpresa, estadoDocumento, registrarDocumentos, hojeISO, listarDocumentos, listarTiposDocumento, resumoDocumentos, ultimoPorTipo, type Documento, type Empresa, type EstadoDocumento, type TipoDocumento } from '../../lib/empresas';
import { ResumoBadge } from '../../pages/Empresas';

const TOM_ESTADO: Record<EstadoDocumento, Tom> = {
  pendente: 'ruim', ok: 'bom', vence_em_breve: 'alerta', vencido: 'ruim',
};

type Marcacao = { status: 'pendente' | 'entregue'; validade: string };


/**
 * Documentos do art. 6º. A SECONSER marca cada um como entregue ou
 * pendente (e a validade, nos que vencem); as mudanças ficam em rascunho
 * até "Salvar documentos", que grava todas de uma vez.
 */

export function Documentos({ empresa }: { empresa: Empresa }) {
  const [tipos, setTipos] = useState<TipoDocumento[]>([]);
  const [docs, setDocs] = useState<Documento[]>([]);
  const [rascunho, setRascunho] = useState<Record<string, Marcacao>>({});
  const [error, setError] = useState<unknown>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [salvando, setSalvando] = useState(false);

  const recarregar = () =>
    Promise.all([listarTiposDocumento(), listarDocumentos(empresa.id)])
      // Só os documentos exigidos do perfil da empresa (telecom, gás, saneamento, construtora, terceirizada).
      .then(([t, d]) => { setTipos(tiposDaEmpresa(t, empresa)); setDocs(d); setRascunho({}); })
      .catch(setError)
      .finally(() => setLoading(false));

  // Recarrega só ao trocar de empresa: regravar a ficha não pode apagar o rascunho de documentos.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void recarregar(); }, [empresa.id]);

  const hoje = hojeISO();
  const ultimos = ultimoPorTipo(docs);
  const salvo = (codigo: string): Marcacao => {
    const d = ultimos.get(codigo);
    return { status: d?.status ?? 'pendente', validade: d?.validade ?? '' };
  };
  const atual = (codigo: string) => rascunho[codigo] ?? salvo(codigo);

  const alterados = tipos.filter((t) => {
    const r = rascunho[t.codigo];
    if (!r) return false;
    const s0 = salvo(t.codigo);
    return r.status !== s0.status || (r.status === 'entregue' && r.validade !== s0.validade);
  });
  const semValidade = alterados.filter(
    (t) => t.tem_validade && atual(t.codigo).status === 'entregue' && !atual(t.codigo).validade,
  );

  const marcar = (codigo: string, m: Partial<Marcacao>) => {
    setAviso(null); setError(null);
    setRascunho((r) => ({ ...r, [codigo]: { ...atual(codigo), ...m } }));
  };

  const salvar = async () => {
    setSalvando(true); setError(null); setAviso(null);
    try {
      await registrarDocumentos(empresa.id, alterados.map((t) => ({
        tipo: t.codigo, status: atual(t.codigo).status, validade: atual(t.codigo).validade || null,
      })));
      const n = alterados.length;
      await recarregar();
      setAviso(`${n} documento${n > 1 ? 's' : ''} salvo${n > 1 ? 's' : ''}.`);
    } catch (err) { setError(err); } finally { setSalvando(false); }
  };

  const barra = (
    <div className="flex flex-wrap items-center justify-end gap-3">
      <AvisoFlutuante mensagem={aviso} onFechar={() => setAviso(null)} />
      {semValidade.length > 0 && (
        <span className="text-sm text-baixa">Informe a validade de: {semValidade.map((t) => t.nome).join(', ')}.</span>
      )}
      {alterados.length > 0 && (
        <Button variant="secondary" disabled={salvando} onClick={() => { setRascunho({}); setAviso(null); }}>
          Descartar
        </Button>
      )}
      <Button disabled={salvando || alterados.length === 0 || semValidade.length > 0} onClick={() => void salvar()}>
        {salvando ? 'Salvando…' : alterados.length > 0 ? `Salvar documentos (${alterados.length})` : 'Salvar documentos'}
      </Button>
    </div>
  );

  return (
    <Card
      title="Documentos"
      action={!loading && <ResumoBadge r={resumoDocumentos(tipos, docs, hoje)} />}
    >
      <ErrorNote error={error} />
      {loading ? <Spinner /> : (
        <>
          <ul className="divide-y divide-tinta-100">
            {tipos.map((t) => (
              <LinhaDocumento
                key={t.codigo}
                tipo={t}
                doc={ultimos.get(t.codigo)}
                estado={estadoDocumento(t, ultimos.get(t.codigo), hoje)}
                marcacao={atual(t.codigo)}
                alterado={alterados.includes(t)}
                disabled={salvando}
                onMarcar={(m) => marcar(t.codigo, m)}
              />
            ))}
          </ul>
          <div className="sticky bottom-0 -mx-5 -mb-5 mt-2 rounded-b-md border-t border-tinta-200 bg-white/95 px-5 py-3 backdrop-blur-sm">
            {barra}
          </div>
        </>
      )}
    </Card>
  );
}

function LinhaDocumento({
  tipo, doc, estado, marcacao, alterado, disabled, onMarcar,
}: {
  tipo: TipoDocumento;
  doc: Documento | undefined;
  estado: EstadoDocumento;
  marcacao: Marcacao;
  alterado: boolean;
  disabled: boolean;
  onMarcar: (m: Partial<Marcacao>) => void;
}) {
  const exibirEstado = estado === 'pendente' && !tipo.obrigatorio ? null : estado;
  const nome = `status-${tipo.codigo}`;

  return (
    <li className={`py-3 ${alterado ? '-mx-5 bg-atencao/6 px-5' : ''}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium text-tinta-800">{tipo.nome}</div>
          <div className="text-xs text-tinta-500">
            {tipo.obrigatorio ? 'Obrigatório' : 'Quando aplicável'}
            {doc && <> · última marcação em {dataBR(doc.enviado_em)}</>}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="flex items-center gap-2 text-sm text-tinta-700">
              <input type="radio" name={nome} checked={marcacao.status === 'pendente'} disabled={disabled}
                     onChange={() => onMarcar({ status: 'pendente' })} />
              Pendente
            </label>
            <label className="flex items-center gap-2 text-sm text-tinta-700">
              <input type="radio" name={nome} checked={marcacao.status === 'entregue'} disabled={disabled}
                     onChange={() => onMarcar({ status: 'entregue' })} />
              Entregue
            </label>
            {tipo.tem_validade && marcacao.status === 'entregue' && (
              <label className="flex items-center gap-2 text-sm text-tinta-700">
                válido até
                <input type="date" className={`${inputClass} w-auto! py-1!`} value={marcacao.validade}
                       disabled={disabled} required
                       onChange={(e) => onMarcar({ validade: e.target.value })} />
              </label>
            )}
            {alterado && <span className="text-xs font-medium text-atencao">alterado, falta salvar</span>}
          </div>
        </div>
        {exibirEstado && <Badge tom={TOM_ESTADO[exibirEstado]}>{ESTADO_LABEL[exibirEstado]}</Badge>}
      </div>
    </li>
  );
}
