import { useCallback, useEffect, useState } from 'react';
import { Aviso } from '../Aviso';
import { AvisoFlutuante } from '../AvisoFlutuante';
import { Dialogo } from '../Dialogo';
import { SecaoFormulario } from '../SecaoFormulario';
import { dataBR } from '../Situacao';
import { Badge, Button, Empty, ErrorNote, Field, Spinner, inputClass, tabela } from '../ui';
import { aprovarSolicitacao, type Representante } from '../../lib/contas';
import {
  dominio, listarSolicitacoes, mensagemDeAcesso, recusarSolicitacao, type SolicitacaoAcesso,
} from '../../lib/solicitacoesAcesso';

const dataHora = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';

/** Como o e-mail pedido confere com o do cadastro (o banco já conferiu; o gestor vê o porquê). */
function conferencia(s: SolicitacaoAcesso): string {
  const cadastro = s.empresas?.email?.trim().toLowerCase() ?? '';
  if (cadastro === s.email) return 'mesmo e-mail do cadastro';
  if (cadastro && dominio(cadastro) === dominio(s.email)) return `mesmo domínio do cadastro (@${dominio(s.email)})`;
  return 'o e-mail do cadastro mudou depois do pedido';
}

interface Aprovado { nome: string; email: string; razaoSocial: string; senha: string }

/**
 * Pedidos de acesso das empresas ao portal: só o gestor aprova ou recusa. Aprovar cria a conta com
 * senha provisória, mostrada uma única vez para o gestor enviar pelo e-mail institucional.
 */
export function SolicitacoesAcesso() {
  const [lista, setLista] = useState<SolicitacaoAcesso[] | null>(null);
  const [erro, setErro] = useState<unknown>(null);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [aprovando, setAprovando] = useState<SolicitacaoAcesso | null>(null);
  const [recusando, setRecusando] = useState<SolicitacaoAcesso | null>(null);

  const carregar = useCallback(() => { listarSolicitacoes().then(setLista).catch(setErro); }, []);
  useEffect(() => { carregar(); }, [carregar]);

  if (!lista && !erro) return <Spinner />;
  const pendentes = (lista ?? []).filter((s) => s.situacao === 'pendente').sort((a, b) => a.pedida_em.localeCompare(b.pedida_em));
  const decididas = (lista ?? []).filter((s) => s.situacao !== 'pendente');

  return (
    <div className="space-y-6">
      <AvisoFlutuante mensagem={mensagem} onFechar={() => setMensagem(null)} />
      <ErrorNote error={erro} />

      <SecaoFormulario id="pendentes" icone="lock" titulo={`Pedidos pendentes (${pendentes.length})`}
        descricao="O banco só aceita pedidos com o CNPJ de empresa ativa e e-mail do mesmo domínio do cadastro (ou o mesmo e-mail, quando o cadastro usa webmail). Confira com a empresa antes de aprovar.">
        {pendentes.length === 0 ? <Empty>Nenhum pedido esperando decisão.</Empty> : (
          <ul aria-label="Pedidos pendentes" className="divide-y divide-tinta-100">
            {pendentes.map((s) => (
              <li key={s.id} className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0 text-sm">
                  <div className="font-semibold text-tinta-900">{s.nome} <span className="font-normal text-tinta-600">· {s.cargo}</span></div>
                  <div className="text-tinta-700">{s.empresas?.razao_social ?? 'Empresa'} <span className="text-tinta-500">({s.empresas?.codigo_cadex})</span></div>
                  <div className="break-all text-tinta-700">{s.email}</div>
                  <div className="text-xs text-tinta-500">
                    {conferencia(s)} · cadastro: <span className="break-all">{s.empresas?.email}</span> · pedido em {dataHora(s.pedida_em)}
                  </div>
                </div>
                <div className="flex flex-none gap-2">
                  <Button className="px-3! py-1.5!" aria-label={`Aprovar o pedido de ${s.nome}`} onClick={() => setAprovando(s)}>Aprovar</Button>
                  <Button variant="secondary" className="px-3! py-1.5!" aria-label={`Recusar o pedido de ${s.nome}`} onClick={() => setRecusando(s)}>Recusar</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </SecaoFormulario>

      <SecaoFormulario id="decididos" icone="clock" titulo={`Pedidos decididos (${decididas.length})`}
        descricao="Histórico das decisões. Desativar um acesso já aprovado é feito pelo administrador, em Administração.">
        {decididas.length === 0 ? <Empty>Nenhum pedido decidido.</Empty> : (
          <div className={tabela.moldura}>
            <table className={tabela.tabela}>
              <thead className={tabela.cabeca}>
                <tr>
                  <th className={tabela.th}>Pessoa</th>
                  <th className={tabela.th}>Empresa</th>
                  <th className={tabela.th}>Decisão</th>
                  <th className={tabela.th}>Motivo</th>
                </tr>
              </thead>
              <tbody>
                {decididas.map((s) => (
                  <tr key={s.id} className={tabela.linha}>
                    <td className={tabela.td}>
                      <div className="text-tinta-900">{s.nome}</div>
                      <div className="break-all text-xs text-tinta-500">{s.email}</div>
                    </td>
                    <td className={tabela.td}>{s.empresas?.razao_social ?? '—'}</td>
                    <td className={tabela.td}>
                      {s.situacao === 'aprovada' ? <Badge tom="bom">Aprovado</Badge> : <Badge tom="ruim">Recusado</Badge>}
                      <div className="mt-1 text-xs text-tinta-500">{dataBR(s.decidida_em)}</div>
                    </td>
                    <td className={`${tabela.td} text-tinta-700`}>{s.motivo ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SecaoFormulario>

      <DialogoAprovar pedido={aprovando} onFechar={(houve) => { setAprovando(null); if (houve) carregar(); }} />
      <DialogoRecusar pedido={recusando} onFechar={(msg) => {
        setRecusando(null);
        if (msg) { setMensagem(msg); carregar(); }
      }} />
    </div>
  );
}

function DialogoAprovar({ pedido, onFechar }: { pedido: SolicitacaoAcesso | null; onFechar: (houveAprovacao: boolean) => void }) {
  const [papel, setPapel] = useState<Representante['papel']>('representante');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<unknown>(null);
  const [aprovado, setAprovado] = useState<Aprovado | null>(null);
  const [copiado, setCopiado] = useState(false);

  useEffect(() => { setPapel('representante'); setErro(null); setAprovado(null); setCopiado(false); }, [pedido]);

  const aprovar = async () => {
    if (!pedido) return;
    setBusy(true); setErro(null);
    try {
      const r = await aprovarSolicitacao(pedido.id, papel);
      setAprovado({ nome: pedido.nome, email: r.email, razaoSocial: pedido.empresas?.razao_social ?? 'sua empresa', senha: r.senha });
    } catch (err) { setErro(err); } finally { setBusy(false); }
  };

  const texto = aprovado
    ? mensagemDeAcesso({ ...aprovado, endereco: `${window.location.origin}/empresa/entrar` })
    : '';

  return (
    <Dialogo aberto={!!pedido} onFechar={() => onFechar(!!aprovado)} largura="max-w-xl"
      titulo={aprovado ? 'Acesso aprovado' : 'Aprovar pedido de acesso'}
      descricao={pedido ? `${pedido.nome}, ${pedido.empresas?.razao_social ?? ''}` : undefined}>
      {aprovado ? (
        <div className="space-y-4 text-sm">
          <Aviso tom="atencao" titulo="A senha provisória não aparece de novo">
            Envie a mensagem abaixo pelo e-mail institucional ao endereço do pedido. Se a senha se perder, peça ao administrador
            que redefina a senha da conta (ela volta a ser provisória).
          </Aviso>
          <dl className="grid gap-3 sm:grid-cols-2">
            <div><dt className="text-tinta-500">E-mail de acesso</dt><dd className="break-all font-medium text-tinta-900">{aprovado.email}</dd></div>
            <div><dt className="text-tinta-500">Senha provisória</dt><dd className="tabular font-mono text-base font-semibold text-tinta-900">{aprovado.senha}</dd></div>
          </dl>
          <Field label="Mensagem para o e-mail institucional">
            <textarea className={`${inputClass} min-h-48 font-mono text-xs`} readOnly value={texto} />
          </Field>
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={() => {
              void navigator.clipboard?.writeText(texto).then(() => setCopiado(true)).catch(() => setCopiado(false));
            }}>Copiar mensagem</Button>
            <Button variant="secondary" onClick={() => onFechar(true)}>Concluir</Button>
            {copiado && <span role="status" className="font-medium text-alta">Mensagem copiada.</span>}
          </div>
        </div>
      ) : pedido && (
        <div className="space-y-4 text-sm">
          <dl className="grid gap-3 sm:grid-cols-2">
            <div><dt className="text-tinta-500">Cargo</dt><dd className="text-tinta-900">{pedido.cargo}</dd></div>
            <div><dt className="text-tinta-500">E-mail</dt><dd className="break-all text-tinta-900">{pedido.email}</dd></div>
            <div className="sm:col-span-2"><dt className="text-tinta-500">Conferência</dt><dd className="text-tinta-900">{conferencia(pedido)}</dd></div>
          </dl>
          <Field label="Papel no portal" required>
            <select className={inputClass} value={papel} onChange={(e) => setPapel(e.target.value as Representante['papel'])}>
              <option value="representante">Representante</option>
              <option value="operador">Operador</option>
            </select>
          </Field>
          <p className="text-tinta-600">
            A conta é criada com uma senha provisória. No primeiro acesso, a pessoa cadastra a verificação em duas etapas e troca
            a senha; até lá, o portal não mostra nenhum dado da empresa.
          </p>
          <ErrorNote error={erro} />
          <div className="flex flex-wrap gap-3">
            <Button disabled={busy} onClick={() => void aprovar()}>{busy ? 'Criando a conta…' : 'Aprovar e criar a conta'}</Button>
            <Button variant="secondary" onClick={() => onFechar(false)}>Cancelar</Button>
          </div>
        </div>
      )}
    </Dialogo>
  );
}

function DialogoRecusar({ pedido, onFechar }: { pedido: SolicitacaoAcesso | null; onFechar: (mensagem: string | null) => void }) {
  const [motivo, setMotivo] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<unknown>(null);
  useEffect(() => { setMotivo(''); setErro(null); }, [pedido]);

  const recusar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pedido) return;
    setBusy(true); setErro(null);
    try {
      await recusarSolicitacao(pedido.id, motivo);
      onFechar(`Pedido de ${pedido.nome} recusado.`);
    } catch (err) { setErro(err); } finally { setBusy(false); }
  };

  return (
    <Dialogo aberto={!!pedido} onFechar={() => onFechar(null)} largura="max-w-xl" titulo="Recusar pedido de acesso"
      descricao={pedido ? `${pedido.nome}, ${pedido.empresas?.razao_social ?? ''}` : undefined}>
      <form className="space-y-4 text-sm" onSubmit={(e) => void recusar(e)}>
        <Field label="Motivo da recusa" hint="Fica no histórico e na auditoria. A pessoa não é avisada pelo sistema." required>
          <textarea className={`${inputClass} min-h-24`} required value={motivo} onChange={(e) => setMotivo(e.target.value)} />
        </Field>
        <ErrorNote error={erro} />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" variant="danger" disabled={busy}>{busy ? 'Recusando…' : 'Recusar pedido'}</Button>
          <Button variant="secondary" onClick={() => onFechar(null)}>Cancelar</Button>
        </div>
      </form>
    </Dialogo>
  );
}
