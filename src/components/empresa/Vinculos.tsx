import { dataBR } from './datas';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, Card, ErrorNote, Spinner, inputClass } from '../ui';
import { SituacaoBadge } from '../Situacao';
import { TIPO_LABEL, criarVinculo, criarVinculoOrgao, definirFimVinculo, hojeISO, listarVinculos, nomeEmpresa, situacaoEfetiva, type Empresa, type Vinculo } from '../../lib/empresas';
import { listarOrgaos, nomeOrgao, type Orgao } from '../../lib/orgaos';

export function Vinculos({
  empresa, todas, podeEditar,
}: { empresa: Empresa; todas: Empresa[]; podeEditar: boolean }) {
  const [vinculos, setVinculos] = useState<Vinculo[] | null>(null);
  const [orgaos, setOrgaos] = useState<Orgao[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const recarregar = useCallback(() =>
    listarVinculos()
      .then((v) => setVinculos(v.filter((x) => x.contratada_id === empresa.id || x.contratante_id === empresa.id)))
      .catch(setError), [empresa.id]);

  useEffect(() => { void recarregar(); }, [recarregar]);
  useEffect(() => { listarOrgaos().then(setOrgaos).catch(setError); }, []);

  const agir = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); await recarregar(); }
    catch (err) { setError(err); }
    finally { setBusy(false); }
  };

  const ehTerceirizada = empresa.tipo === 'terceirizada';
  const lista = vinculos ?? [];
  const contratadaPor = lista.filter((v) => v.contratada_id === empresa.id);
  const contrata = lista.filter((v) => v.contratante_id === empresa.id);

  // Quem ainda pode entrar em cada lado (o banco recusa ciclos na cadeia).
  const podemContratar = todas.filter((o) =>
    o.id !== empresa.id && !contratadaPor.some((v) => v.contratante_id === o.id));
  const orgaosPorId = new Map(orgaos.map((o) => [o.id, o]));
  const podemContratarOrgaos = orgaos.filter((o) => !contratadaPor.some((v) => v.orgao_contratante_id === o.id));
  const podemSerContratadas = todas.filter((o) =>
    o.tipo === 'terceirizada' && o.id !== empresa.id && !contrata.some((v) => v.contratada_id === o.id));

  return (
    <Card title="Vínculos de contratação">
      <ErrorNote error={error} />
      {!vinculos ? <Spinner /> : (
        <div className="space-y-5">
          {ehTerceirizada && (
            <LadoVinculo
              titulo="Contratada por"
              dica="Operadoras, concessionárias, construtoras, órgãos públicos e, em caso de subcontratação, terceirizadas."
              vinculos={contratadaPor}
              outra={(v) => v.contratante_id ?? ''}
              todas={todas}
              orgaosPorId={orgaosPorId}
              vazio="Nenhuma contratante vinculada."
              podeEditar={podeEditar}
              busy={busy}
              opcoes={podemContratar}
              opcoesOrgaos={podemContratarOrgaos}
              rotuloIncluir="Vincular contratante…"
              onIncluir={(id) => agir(() => id.startsWith('orgao:')
                ? criarVinculoOrgao(id.slice('orgao:'.length), empresa.id)
                : criarVinculo(id, empresa.id))}
              onFim={(v) => agir(() => definirFimVinculo(v.id, v.fim ? null : hojeISO()))}
            />
          )}
          <LadoVinculo
            titulo={ehTerceirizada ? 'Subcontratadas' : 'Terceirizadas contratadas'}
            dica={ehTerceirizada
              ? 'Subcontratadas também precisam de inscrição própria no CADEX.'
              : undefined}
            vinculos={contrata}
            outra={(v) => v.contratada_id}
            todas={todas}
            vazio={ehTerceirizada ? 'Nenhuma subcontratada.' : 'Nenhuma terceirizada vinculada.'}
            podeEditar={podeEditar}
            busy={busy}
            opcoes={podemSerContratadas}
            rotuloIncluir={ehTerceirizada ? 'Vincular subcontratada…' : 'Vincular terceirizada…'}
            onIncluir={(id) => agir(() => criarVinculo(empresa.id, id))}
            onFim={(v) => agir(() => definirFimVinculo(v.id, v.fim ? null : hojeISO()))}
          />
        </div>
      )}
    </Card>
  );
}

function LadoVinculo({
  titulo, dica, vinculos, outra, todas, orgaosPorId, vazio, podeEditar, busy, opcoes, opcoesOrgaos, rotuloIncluir, onIncluir, onFim,
}: {
  titulo: string;
  dica?: string;
  vinculos: Vinculo[];
  outra: (v: Vinculo) => string;
  todas: Empresa[];
  /** Órgãos públicos, para exibir o vínculo cuja contratante é um órgão. */
  orgaosPorId?: Map<string, Orgao>;
  vazio: string;
  podeEditar: boolean;
  busy: boolean;
  opcoes: Empresa[];
  /** Órgãos públicos oferecidos no seletor (só no lado "Contratada por"). */
  opcoesOrgaos?: Orgao[];
  rotuloIncluir: string;
  onIncluir: (id: string) => Promise<void>;
  onFim: (v: Vinculo) => Promise<void>;
}) {
  const [nova, setNova] = useState('');
  const porId = new Map(todas.map((e) => [e.id, e]));

  return (
    <div>
      <h3 className="text-sm font-semibold text-tinta-700">{titulo}</h3>
      {dica && <p className="text-xs text-tinta-500">{dica}</p>}
      {vinculos.length === 0 ? (
        <p className="mt-2 text-sm text-tinta-500">{vazio}</p>
      ) : (
        <ul className="mt-1 divide-y divide-tinta-100">
          {vinculos.map((v) => {
            const e = porId.get(outra(v));
            const o = v.orgao_contratante_id ? orgaosPorId?.get(v.orgao_contratante_id) : undefined;
            return (
              <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <div>
                  {o ? (
                    <>
                      <span className="font-medium text-tinta-800">{nomeOrgao(o)}</span>
                      <span className="ml-2"><Badge>Órgão público</Badge></span>
                    </>
                  ) : e ? (
                    <>
                      <Link to={`/empresas/${e.id}`} className="font-medium text-marca-700 hover:underline">
                        {nomeEmpresa(e)}
                      </Link>
                      <span className="tabular ml-2 text-xs text-tinta-500">{e.codigo_cadex}</span>
                      <span className="ml-2 text-xs text-tinta-500">{TIPO_LABEL[e.tipo]}</span>
                    </>
                  ) : '—'}
                  <div className="text-xs text-tinta-500">
                    desde {dataBR(v.inicio)}{v.fim && `, encerrado em ${dataBR(v.fim)}`}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {e && <SituacaoBadge s={situacaoEfetiva(e, hojeISO())} />}
                  <Badge tom={v.fim ? 'neutro' : 'bom'}>{v.fim ? 'Encerrado' : 'Ativo'}</Badge>
                  {podeEditar && (
                    <Button variant="secondary" className="px-2! py-1! text-xs" disabled={busy}
                            onClick={() => void onFim(v)}>
                      {v.fim ? 'Reativar' : 'Encerrar'}
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {podeEditar && (opcoes.length > 0 || (opcoesOrgaos?.length ?? 0) > 0) && (
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <select aria-label={rotuloIncluir} className={`${inputClass} w-auto!`} value={nova}
                  onChange={(e) => setNova(e.target.value)}>
            <option value="">{rotuloIncluir}</option>
            {opcoesOrgaos && opcoesOrgaos.length > 0 ? (
              <>
                <optgroup label="Empresas">
                  {opcoes.map((o) => (
                    <option key={o.id} value={o.id}>{nomeEmpresa(o)} ({o.codigo_cadex})</option>
                  ))}
                </optgroup>
                <optgroup label="Órgãos públicos">
                  {opcoesOrgaos.map((o) => (
                    <option key={o.id} value={`orgao:${o.id}`}>{nomeOrgao(o)}</option>
                  ))}
                </optgroup>
              </>
            ) : (
              opcoes.map((o) => (
                <option key={o.id} value={o.id}>{nomeEmpresa(o)} ({o.codigo_cadex})</option>
              ))
            )}
          </select>
          <Button variant="secondary" disabled={busy || !nova}
                  onClick={() => void onIncluir(nova).then(() => setNova(''))}>
            Vincular
          </Button>
        </div>
      )}
    </div>
  );
}
