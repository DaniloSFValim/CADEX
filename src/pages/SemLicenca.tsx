import { Suspense, lazy, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Button, Card, Empty, ErrorNote, Field, Spinner, Titulo, botaoLink, inputClass, tabela } from '../components/ui';
import { dataBR } from '../components/Situacao';
import { useAuth } from '../lib/auth';
import { SETORES, SETOR_LABEL, atuaNoSetor, hojeISO, listarEmpresas, nomeEmpresa, type Empresa, type Setor } from '../lib/empresas';
import { listarTipos, type TipoIntervencao as TipoDeObra } from '../lib/tiposIntervencao';
import { TIPO_INTERVENCAO_LABEL, TIPOS_INTERVENCAO, type TipoIntervencao, coordenadaTexto, lerCoordenada } from '../lib/licencas';
import { listarOrgaos, nomeOrgao, type Orgao } from '../lib/orgaos';
import { lerAreaWkb, lerSegmentos, type Segmento } from '../lib/areaTrecho';

const DesenhoArea = lazy(() => import('../components/DesenhoArea'));
import {
  FORM_SEM_LICENCA_VAZIO, MODO_EXECUCAO_LABEL, SITUACAO_SEM_LICENCA_LABEL, listarSemLicenca, montarSemLicenca,
  salvarSemLicenca, type FormEmpresaAdicional, type FormSemLicenca, type IntervencaoSemLicenca, type ModoExecucao, type PapelEmpresa,
  type SituacaoSemLicenca, PAPEL_EMPRESA_LABEL,
} from '../lib/semLicenca';

/** Lista das obras e serviços sem licença. Só gestor e licenciador criam ou alteram. */
export default function SemLicenca() {
  const { podeLicenciar } = useAuth();
  const [lista, setLista] = useState<IntervencaoSemLicenca[] | null>(null);
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [orgaos, setOrgaos] = useState<Orgao[]>([]);
  const [erro, setErro] = useState<unknown>(null);
  const aviso = (useLocation().state as { aviso?: string } | null)?.aviso;
  const porEmpresa = useMemo(() => new Map(empresas.map((e) => [e.id, e])), [empresas]);
  const porOrgao = useMemo(() => new Map(orgaos.map((o) => [o.id, o])), [orgaos]);

  useEffect(() => {
    Promise.all([listarSemLicenca(), listarEmpresas(), listarOrgaos()])
      .then(([l, e, o]) => { setLista(l); setEmpresas(e); setOrgaos(o); })
      .catch(setErro);
  }, []);

  if (!lista && !erro) return <Spinner />;

  return (
    <>
      <Titulo
        trilha={<><Link to="/obras" className="hover:underline">Obras</Link> / Sem licença</>}
        titulo="Obras e serviços sem licença"
        descricao="Intervenções que não passam pelo processo de licença de obra. Ficam fora das licenças, da consulta pública e dos dados abertos."
        acoes={podeLicenciar && <Link to="/obras/sem-licenca/nova" className={botaoLink.primary}>Registrar sem licença</Link>}
      />
      {aviso && <p role="status" className="mb-4 border-l-4 border-alta bg-alta/6 px-4 py-2 text-sm text-tinta-800">{aviso}</p>}
      <ErrorNote error={erro} />
      <Card title={`Registros (${lista?.length ?? 0})`} semPadding>
        {lista && lista.length === 0 && <Empty>Nenhum registro sem licença ainda.</Empty>}
        {lista && lista.length > 0 && (
          <div className={tabela.moldura}>
            <table className={tabela.tabela}>
              <thead className={tabela.cabeca}>
                <tr>
                  <th className={tabela.th}>Intervenção</th>
                  <th className={tabela.th}>Contratante</th>
                  <th className={tabela.th}>Executora</th>
                  <th className={tabela.th}>Período</th>
                  <th className={tabela.th}>Situação</th>
                  <th className={tabela.th}><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody>
                {lista.map((r) => (
                  <tr key={r.id} className={tabela.linha}>
                    <td className={tabela.td}>
                      <div className="font-medium text-tinta-900">{r.escopo}</div>
                      <div className="text-xs text-tinta-500">{TIPO_INTERVENCAO_LABEL[r.tipo_intervencao]}, {SETOR_LABEL[r.setor]}, {r.logradouro}{r.bairro ? `, ${r.bairro}` : ''}</div>
                    </td>
                    <td className={tabela.td}>{porOrgao.get(r.contratante_orgao_id) ? nomeOrgao(porOrgao.get(r.contratante_orgao_id)!) : '—'}</td>
                    <td className={tabela.td}>
                      {r.executora_modo === 'propria_orgao' ? 'Própria do órgão'
                        : r.executora_modo === 'empresa' ? (porEmpresa.get(r.executora_id ?? '') ? nomeEmpresa(porEmpresa.get(r.executora_id ?? '')!) : '—')
                          : `${r.executora_razao_social ?? '—'} (fora do cadastro)`}
                    </td>
                    <td className={`${tabela.td} tabular whitespace-nowrap text-xs`}>
                      {r.inicio_previsto ? dataBR(r.inicio_previsto) : '—'} a {r.fim_previsto ? dataBR(r.fim_previsto) : '—'}
                    </td>
                    <td className={tabela.td}>{SITUACAO_SEM_LICENCA_LABEL[r.situacao]}</td>
                    <td className={`${tabela.td} text-right`}>
                      {podeLicenciar && <Link to={`/obras/sem-licenca/${r.id}`} className="font-semibold text-marca-700 hover:underline">Editar</Link>}
                      {!podeLicenciar && <span className="text-xs text-tinta-500">Consulta</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

/** Formulário de cadastro/edição de uma obra ou serviço sem licença. */
export function FormSemLicencaPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { podeLicenciar } = useAuth();
  const [empresas, setEmpresas] = useState<Empresa[] | null>(null);
  const [orgaos, setOrgaos] = useState<Orgao[] | null>(null);
  const [atual, setAtual] = useState<IntervencaoSemLicenca | null>(null);
  const [tipos, setTipos] = useState<TipoDeObra[] | null>(null);
  const [carregado, setCarregado] = useState(!id);
  const [erro, setErro] = useState<unknown>(null);

  useEffect(() => {
    Promise.all([listarEmpresas(), listarOrgaos(), listarTipos(), id ? listarSemLicenca() : Promise.resolve(null)])
      .then(([e, o, t, l]) => {
        setEmpresas(e); setOrgaos(o); setTipos(t);
        if (l) setAtual(l.find((x) => x.id === id) ?? null);
        setCarregado(true);
      })
      .catch(setErro);
  }, [id]);

  // Perfil de consulta (CISP) não registra nada: sem formulário de novo registro.
  if (!id && !podeLicenciar) return <ErrorNote error="Seu perfil é só de consulta." />;
  if (!empresas || !orgaos || !tipos || !carregado) return <Spinner />;
  if (id && !atual) return <ErrorNote error={new Error('Registro não encontrado.')} />;

  return (
    <>
      <Titulo
        trilha={<><Link to="/obras/sem-licenca" className="hover:underline">Sem licença</Link> / {atual ? 'editar' : 'novo'}</>}
        titulo={atual ? 'Editar registro sem licença' : 'Registrar obra ou serviço sem licença'}
        descricao="Para intervenções que não passam pelo processo de licença. Se a licença sair depois, ela é cadastrada à parte e vinculada aqui."
      />
      <FormSemLicenca
        key={atual?.id ?? 'novo'}
        atual={atual}
        empresas={empresas}
        orgaos={orgaos}
        tipos={tipos}
        somenteLeitura={!podeLicenciar}
        onSalvo={(mensagem) => navigate('/obras/sem-licenca', { state: { aviso: mensagem } })}
      />
      <ErrorNote error={erro} />
    </>
  );
}

/** Coordenada digitada ou colada, em [lng, lat] (ordem do mapa). */
function lerCoordenadaPonto(texto: string): [number, number] | null {
  const c = lerCoordenada(texto);
  return c ? [c.lng, c.lat] : null;
}

function paraForm(r: IntervencaoSemLicenca): FormSemLicenca {
  const s = (v: string | null) => v ?? '';
  return {
    setor: r.setor, publica: r.publica, tipo_intervencao: r.tipo_intervencao, tipos_obra: r.tipos_obra, outros_descricao: s(r.outros_descricao),
    escopo: r.escopo, contratante_orgao_id: r.contratante_orgao_id,
    executora_modo: r.executora_modo, executora_id: s(r.executora_id), executora_razao_social: s(r.executora_razao_social),
    executora_cnpj: s(r.executora_cnpj), logradouro: r.logradouro, bairro: s(r.bairro), referencia: s(r.referencia),
    inicio: coordenadaTexto(r.inicio_lat, r.inicio_lng),
    fim: r.fim_lat != null && r.fim_lng != null ? coordenadaTexto(r.fim_lat, r.fim_lng) : '',
    tipo: lerAreaWkb(r.area ?? null) ? 'area' : (lerSegmentos(r.segmentos)?.length ?? 0) > 0 || (r.fim_lat != null && r.fim_lng != null) ? 'segmento' : 'ponto',
    area: lerAreaWkb(r.area ?? null),
    segmentos: lerSegmentos(r.segmentos) ?? [],
    rascunho: [],
    inicio_previsto: s(r.inicio_previsto), fim_previsto: s(r.fim_previsto), situacao: r.situacao,
    concluida_em: s(r.concluida_em), processo_sei: s(r.processo_sei), contrato_numero: s(r.contrato_numero),
    processo_administrativo: s(r.processo_administrativo), ordem_servico_numero: s(r.ordem_servico_numero),
    observacoes: s(r.observacoes), foto_url: s(r.foto_url), fotos_imagens: (r.fotos_imagens ?? []).join('\n'),
    links: (r.links_publicos ?? []).map((l) => ({ rotulo: l.rotulo, url: l.url })),
    adicionais: (r.executoras_adicionais ?? []).map((a) => ({ papel: a.papel, modo: a.modo, executora_id: a.executora_id ?? '', nome: a.nome, cnpj: a.cnpj ?? '' })),
  };
}

function FormSemLicenca({ atual, empresas, orgaos, tipos, somenteLeitura, onSalvo }: {
  atual: IntervencaoSemLicenca | null; empresas: Empresa[]; orgaos: Orgao[]; tipos: TipoDeObra[]; somenteLeitura: boolean;
  onSalvo: (mensagem: string) => void;
}) {
  const [f, setF] = useState<FormSemLicenca>(atual ? paraForm(atual) : { ...FORM_SEM_LICENCA_VAZIO, inicio_previsto: hojeISO() });
  const [mapaAberto, setMapaAberto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<unknown>(null);
  // Registro já feito abre só para leitura; "Editar" libera o formulário.
  const [editando, setEditando] = useState(!atual);
  const ro = somenteLeitura || !editando;
  // Cancelar descarta o que não foi salvo e volta à leitura do registro.
  function cancelar() {
    if (!atual) return;
    setF(paraForm(atual));
    setErro(null);
    setEditando(false);
  }
  const set = <K extends keyof FormSemLicenca>(k: K, v: FormSemLicenca[K]) => setF((x) => ({ ...x, [k]: v }));
  const atualizaAdicional = (i: number, parte: Partial<FormEmpresaAdicional>) =>
    setF((x) => ({ ...x, adicionais: x.adicionais.map((a, j) => (j === i ? { ...a, ...parte } : a)) }));
  const removeAdicional = (i: number) => setF((x) => ({ ...x, adicionais: x.adicionais.filter((_, j) => j !== i) }));
  const atualizaLink = (i: number, parte: Partial<{ rotulo: string; url: string }>) =>
    setF((x) => ({ ...x, links: x.links.map((l, j) => (j === i ? { ...l, ...parte } : l)) }));
  const removeLink = (i: number) => setF((x) => ({ ...x, links: x.links.filter((_, j) => j !== i) }));

  // Empresa e órgão que servem ao setor escolhido.
  const empresasDoSetor = empresas.filter((e) => e.ativa && atuaNoSetor(e, f.setor));
  // Obra pública: qualquer órgão pode contratar ou executar, em qualquer setor. Sem isso, o setor sem órgão cadastrado não salva.
  const orgaosDoSetor = orgaos.filter((o) => f.publica || o.setores.length === 0 || o.setores.includes(f.setor));
  // Tipos do setor: os ativos, mais os já marcados neste registro (mesmo desativados depois).
  const tiposDoSetor = tipos.filter((t) => t.setor === f.setor && (t.ativo || f.tipos_obra.includes(t.codigo)));

  function alternarTipo(codigo: string, marcado: boolean) {
    set('tipos_obra', marcado ? [...f.tipos_obra, codigo] : f.tipos_obra.filter((c) => c !== codigo));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    const m = montarSemLicenca(f);
    if ('erro' in m) { setErro(new Error(m.erro)); return; }
    setBusy(true);
    try {
      await salvarSemLicenca(m.linha, atual?.id);
      if (atual) setEditando(false);
      onSalvo(atual ? 'Registro atualizado.' : 'Obra ou serviço sem licença registrado.');
    } catch (err) { setErro(err); } finally { setBusy(false); }
  }

  const campo = (k: keyof FormSemLicenca) => ({ value: f[k] as string, disabled: ro, onChange: (e: { target: { value: string } }) => set(k, e.target.value as never) });

  return (
    <form onSubmit={submit} className="flex flex-col gap-8">
      <Card title="O que é">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Setor" required>
            {/* Trocar o setor limpa os tipos: cada setor tem o seu catálogo. */}
            <select className={inputClass} required {...campo('setor')}
                    onChange={(e) => setF((x) => ({ ...x, setor: e.target.value as Setor, tipos_obra: [], outros_descricao: '' }))}>
              {SETORES.map((s) => <option key={s} value={s}>{SETOR_LABEL[s]}</option>)}
            </select>
          </Field>
          <Field label="Tipo" required>
            <select className={inputClass} required {...campo('tipo_intervencao')} onChange={(e) => set('tipo_intervencao', e.target.value as TipoIntervencao | '')}>
              <option value="">Selecione</option>
              {TIPOS_INTERVENCAO.map((t) => <option key={t} value={t}>{TIPO_INTERVENCAO_LABEL[t]}</option>)}
            </select>
          </Field>
          <Field label="Situação" required>
            <select className={inputClass} required {...campo('situacao')} onChange={(e) => set('situacao', e.target.value as SituacaoSemLicenca)}>
              {(Object.keys(SITUACAO_SEM_LICENCA_LABEL) as SituacaoSemLicenca[]).map((s) => <option key={s} value={s}>{SITUACAO_SEM_LICENCA_LABEL[s]}</option>)}
            </select>
          </Field>
        </div>
        <fieldset className="mt-4" disabled={ro}>
          <legend className="text-sm font-medium text-tinta-700">
            Tipo de obra ou serviço <span className="ml-0.5 text-baixa" aria-hidden>*</span>{' '}
            <span className="font-normal text-tinta-500">marque todos que se aplicam</span>
          </legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {tiposDoSetor.map((t) => (
              <label key={t.codigo} className={`flex items-start gap-2 text-sm ${t.ativo ? 'text-tinta-800' : 'text-tinta-500'}`}>
                <input type="checkbox" className="mt-1" checked={f.tipos_obra.includes(t.codigo)}
                       onChange={(e) => alternarTipo(t.codigo, e.target.checked)} />
                <span>{t.rotulo}{t.ativo ? '' : ' (desativado)'}</span>
              </label>
            ))}
            {tiposDoSetor.length === 0 && (
              <p className="text-sm text-tinta-500 sm:col-span-2">Este setor ainda não tem tipos cadastrados. Peça à administração para incluí-los.</p>
            )}
          </div>
          {f.tipos_obra.includes('outros') && (
            <Field label="Descreva o tipo (Outros)" required className="mt-4" hint="Aparece no registro e, depois, na placa.">
              <input className={inputClass} required {...campo('outros_descricao')} />
            </Field>
          )}
        </fieldset>
        <Field label="Escopo" required className="mt-4" hint="O que será feito, em uma ou duas frases.">
          <textarea className={inputClass} rows={2} required {...campo('escopo')} />
        </Field>
      </Card>

      <Card title="Quem contrata e quem executa">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Órgão contratante" required hint="Inclusive a própria SECONSER, quando ela contrata ou executa.">
            <select className={inputClass} required {...campo('contratante_orgao_id')}>
              <option value="">Selecione</option>
              {orgaosDoSetor.map((o) => <option key={o.id} value={o.id}>{nomeOrgao(o)}</option>)}
            </select>
          </Field>
          <label className="inline-flex items-start gap-2 text-sm text-tinta-800 sm:col-span-2">
            <input type="checkbox" className="mt-1" checked={f.publica} onChange={(e) => set('publica', e.target.checked)} />
            <span>Obra pública (contratada ou executada pelo órgão). No mapa, aparece em violeta e não sai ao concluir.</span>
          </label>
          <Field label="Quem executa" required>
            <select className={inputClass} required {...campo('executora_modo')} onChange={(e) => set('executora_modo', e.target.value as ModoExecucao)}>
              {(Object.keys(MODO_EXECUCAO_LABEL) as ModoExecucao[]).map((m) => <option key={m} value={m}>{MODO_EXECUCAO_LABEL[m]}</option>)}
            </select>
          </Field>
          {f.executora_modo === 'empresa' && (
            <Field label="Empresa executora" required className="sm:col-span-2">
              <select className={inputClass} required {...campo('executora_id')}>
                <option value="">Selecione</option>
                {empresasDoSetor.map((e) => <option key={e.id} value={e.id}>{nomeEmpresa(e)}</option>)}
              </select>
            </Field>
          )}
          {f.executora_modo === 'sem_cadastro' && (
            <>
              <Field label="Razão social da empresa" required>
                <input className={inputClass} required {...campo('executora_razao_social')} />
              </Field>
              <Field label="CNPJ" hint="Opcional, 14 dígitos.">
                <input className={`${inputClass} tabular`} inputMode="numeric" {...campo('executora_cnpj')} />
              </Field>
            </>
          )}
        </div>
        <fieldset className="mt-4" disabled={ro}>
          <legend className="text-sm font-medium text-tinta-700">
            Outras empresas envolvidas <span className="font-normal text-tinta-500">concessionária ou terceirizada, se houver (até 10)</span>
          </legend>
          {f.adicionais.map((a, i) => (
            <div key={i} className="mt-2 grid gap-3 sm:grid-cols-[1fr_1fr_2fr_auto]">
              <select className={inputClass} aria-label={`Papel da empresa ${i + 1}`} value={a.papel}
                      onChange={(e) => atualizaAdicional(i, { papel: e.target.value as PapelEmpresa })}>
                {(Object.keys(PAPEL_EMPRESA_LABEL) as PapelEmpresa[]).map((p) => <option key={p} value={p}>{PAPEL_EMPRESA_LABEL[p]}</option>)}
              </select>
              <select className={inputClass} aria-label={`Modo da empresa ${i + 1}`} value={a.modo}
                      onChange={(e) => atualizaAdicional(i, { modo: e.target.value as 'empresa' | 'sem_cadastro', executora_id: '', nome: '', cnpj: '' })}>
                <option value="empresa">Cadastrada no CADEX</option>
                <option value="sem_cadastro">Fora do cadastro</option>
              </select>
              {a.modo === 'empresa' ? (
                <select className={inputClass} aria-label={`Empresa ${i + 1}`} value={a.executora_id}
                        onChange={(e) => {
                          const e2 = empresas.find((x) => x.id === e.target.value);
                          atualizaAdicional(i, { executora_id: e.target.value, nome: e2 ? nomeEmpresa(e2) : '' });
                        }}>
                  <option value="">Selecione</option>
                  {empresas.filter((e) => e.ativa).map((e) => <option key={e.id} value={e.id}>{nomeEmpresa(e)}</option>)}
                </select>
              ) : (
                <div className="flex gap-2">
                  <input className={inputClass} aria-label={`Razão social ${i + 1}`} placeholder="Razão social" value={a.nome}
                         onChange={(e) => atualizaAdicional(i, { nome: e.target.value })} />
                  <input className={`${inputClass} tabular`} aria-label={`CNPJ ${i + 1}`} placeholder="CNPJ (opcional)" inputMode="numeric" value={a.cnpj}
                         onChange={(e) => atualizaAdicional(i, { cnpj: e.target.value })} />
                </div>
              )}
              <button type="button" className="text-sm font-semibold text-baixa hover:underline" onClick={() => removeAdicional(i)}>Remover</button>
            </div>
          ))}
          <button type="button" className="mt-3 text-sm font-semibold text-marca-700 hover:underline disabled:opacity-50"
                  disabled={f.adicionais.length >= 10}
                  onClick={() => setF((x) => ({ ...x, adicionais: [...x.adicionais, { papel: 'terceirizada', modo: 'empresa', executora_id: '', nome: '', cnpj: '' }] }))}>
            + Adicionar empresa
          </button>
        </fieldset>
        <fieldset className="mt-4" disabled={ro}>
          <legend className="text-sm font-medium text-tinta-700">
            Links da obra <span className="font-normal text-tinta-500">projeto, documentos ou outros (https, até 8)</span>
          </legend>
          {f.links.map((l, i) => (
            <div key={i} className="mt-2 grid gap-3 sm:grid-cols-[1fr_2fr_auto]">
              <input className={inputClass} aria-label={`Nome do link ${i + 1}`} placeholder="Ex.: Projeto" value={l.rotulo}
                     onChange={(e) => atualizaLink(i, { rotulo: e.target.value })} />
              <input className={inputClass} aria-label={`Endereço do link ${i + 1}`} placeholder="https://" value={l.url}
                     onChange={(e) => atualizaLink(i, { url: e.target.value })} />
              <button type="button" className="text-sm font-semibold text-baixa hover:underline" onClick={() => removeLink(i)}>Remover</button>
            </div>
          ))}
          <button type="button" className="mt-3 text-sm font-semibold text-marca-700 hover:underline disabled:opacity-50"
                  disabled={f.links.length >= 8}
                  onClick={() => setF((x) => ({ ...x, links: [...x.links, { rotulo: '', url: '' }] }))}>
            + Adicionar link
          </button>
        </fieldset>
      </Card>

      <Card title="Onde e quando">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Logradouro" required><input className={inputClass} required {...campo('logradouro')} /></Field>
          <Field label="Bairro"><input className={inputClass} {...campo('bairro')} /></Field>
          <fieldset className="flex flex-wrap items-center gap-x-5 gap-y-2 sm:col-span-2" disabled={ro}>
            <legend className="mb-1 text-sm font-medium text-tinta-800">Tipo de trecho</legend>
            {([['ponto', 'Ponto'], ['segmento', 'Segmento'], ['area', 'Área']] as const).map(([tipo, rotulo]) => (
              <label key={tipo} className="inline-flex items-center gap-2 text-sm text-tinta-800">
                <input type="radio" name="tipo-trecho-sem-licenca" value={tipo} checked={f.tipo === tipo}
                       onChange={() => setF((x) => ({
                         ...x, tipo, fim: tipo === 'segmento' ? x.fim : '', area: tipo === 'area' ? x.area : null,
                         segmentos: tipo === 'segmento' ? x.segmentos : [], rascunho: tipo === 'segmento' ? x.rascunho : [],
                       }))}
                       className="accent-marca-600" />
                {rotulo}
              </label>
            ))}
          </fieldset>
          {f.tipo !== 'area' && (
            <Field label={f.tipo === 'segmento' ? 'Início (coordenadas)' : 'Ponto (coordenadas)'} required
                   hint="Cole do Google Maps: lat, lng. Deve estar em Niterói.">
              <input className={`${inputClass} tabular`} required placeholder="-22.895000, -43.123000" {...campo('inicio')} />
            </Field>
          )}
          {f.tipo === 'segmento' && (
            <Field label="Fim (coordenadas)" required>
              <input className={`${inputClass} tabular`} required placeholder="-22.895000, -43.123000" {...campo('fim')} />
            </Field>
          )}
          {!ro && (
            <div className="flex flex-col gap-3 sm:col-span-2">
              <div>
                <Button variant="secondary" className="px-3! py-1.5!" onClick={() => setMapaAberto((v) => !v)}>
                  {mapaAberto ? 'Ocultar o mapa' : 'Marcar no mapa'}
                </Button>
              </div>
              {mapaAberto && (
                <Suspense fallback={<div className="h-[360px] rounded-sm border border-tinta-200 bg-tinta-50" />}>
                  <DesenhoArea tipo={f.tipo}
                               inicio={lerCoordenadaPonto(f.inicio)} fim={lerCoordenadaPonto(f.fim)} area={f.area} ro={ro}
                               segmentos={f.tipo === 'segmento' ? f.segmentos : undefined} rascunho={f.rascunho}
                               onChange={(p) => setF((x) => {
                                 const prox = { ...x };
                                 if (p.inicio !== undefined) prox.inicio = p.inicio ? coordenadaTexto(p.inicio[1], p.inicio[0]) : '';
                                 if (p.fim !== undefined) prox.fim = p.fim ? coordenadaTexto(p.fim[1], p.fim[0]) : '';
                                 if (p.area !== undefined) prox.area = p.area;
                                 if (p.rascunho !== undefined) prox.rascunho = p.rascunho;
                                 if (p.segmentos !== undefined) {
                                   prox.segmentos = p.segmentos;
                                   // O primeiro segmento preenche início e fim, como nas licenças.
                                   const primeiro: Segmento = p.segmentos[0] ?? [];
                                   const a = primeiro[0];
                                   const b = primeiro.length >= 2 ? primeiro[primeiro.length - 1] : undefined;
                                   prox.inicio = a ? coordenadaTexto(a[1], a[0]) : '';
                                   prox.fim = b ? coordenadaTexto(b[1], b[0]) : '';
                                 }
                                 return prox;
                               })} />
                </Suspense>
              )}
            </div>
          )}
          <Field label="Início previsto"><input type="date" className={inputClass} {...campo('inicio_previsto')} /></Field>
          <Field label="Fim previsto"><input type="date" className={inputClass} {...campo('fim_previsto')} /></Field>
          {f.situacao === 'concluida' && (
            <Field label="Data de conclusão" required><input type="date" className={inputClass} required {...campo('concluida_em')} /></Field>
          )}
        </div>
      </Card>

      <Card title="Documentos (opcionais)">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Processo" hint="Número do processo administrativo que autoriza a obra ou serviço."><input className={`${inputClass} tabular`} {...campo('processo_administrativo')} /></Field>
          <Field label="Contrato"><input className={`${inputClass} tabular`} {...campo('contrato_numero')} /></Field>
          <Field label="Ordem de serviço"><input className={`${inputClass} tabular`} {...campo('ordem_servico_numero')} /></Field>
        </div>
        <Field label="Observações" className="mt-4"><textarea className={inputClass} rows={2} {...campo('observacoes')} /></Field>
      </Card>

      <Card title="Fotos (opcional)">
        <Field label="Pasta com todas as fotos (https)" hint="Pasta pública (Google Drive, OneDrive etc.). Aparece no cartão como “Mais fotos”.">
          <input className={inputClass} type="url" placeholder="https://" {...campo('foto_url')} />
        </Field>
        <Field label="Imagens da galeria (https)" className="mt-4" hint="Um link direto de imagem por linha, até 12. Aparecem como galeria no cartão da consulta pública.">
          <textarea className={`${inputClass} tabular`} rows={4} placeholder="https://…/foto1.jpg" {...campo('fotos_imagens')} />
        </Field>
      </Card>

      {!ro && (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={busy}>{busy ? 'Salvando…' : atual ? 'Salvar alterações' : 'Registrar'}</Button>
          {atual
            ? <Button variant="secondary" type="button" onClick={cancelar}>Cancelar</Button>
            : <Link to="/obras/sem-licenca" className="text-sm font-semibold text-tinta-600 hover:underline">Cancelar</Link>}
        </div>
      )}
      {ro && atual && !somenteLeitura && (
        <div className="flex">
          <Button type="button" onClick={() => setEditando(true)}>Editar registro</Button>
        </div>
      )}
      <ErrorNote error={erro} />
    </form>
  );
}
