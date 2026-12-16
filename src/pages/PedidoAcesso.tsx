import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Aviso } from '../components/Aviso';
import { SituacaoVerificacao, useVerificacaoRobo } from '../components/acesso/VerificacaoRobo';
import { Cabecalho } from '../components/Cabecalho';
import { Rodape } from '../components/Rodape';
import { Button, ErrorNote, Field, inputClass } from '../components/ui';
import { formatCnpj } from '../lib/cnpj';
import { LIMITE_ACESSOS_EMPRESA, solicitarAcesso, validarPedido } from '../lib/solicitacoesAcesso';

/**
 * Pedido de acesso ao portal das empresas. A resposta é sempre a mesma, confira ou não: a página não
 * revela quais CNPJs ou e-mails estão no cadastro. Quem decide é a SECONSER.
 */
export default function PedidoAcesso() {
  const [cnpj, setCnpj] = useState('');
  const [nome, setNome] = useState('');
  const [cargo, setCargo] = useState('');
  const [email, setEmail] = useState('');
  const [erro, setErro] = useState<unknown>(null);
  const [fase, setFase] = useState<'livre' | 'verificando' | 'enviando'>('livre');
  const [enviado, setEnviado] = useState(false);
  const verificacao = useVerificacaoRobo();
  const busy = fase !== 'livre';

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    const pedido = { cnpj, nome, cargo, email };
    const problema = validarPedido(pedido);
    if (problema) { setErro(problema); return; }
    setFase('verificando');
    try {
      const captcha = await verificacao.usar();
      setFase('enviando');
      await solicitarAcesso(pedido, captcha);
      setEnviado(true);
    } catch (err) {
      setErro(err);
      // A solução usada não vale de novo: já começa a próxima para o reenvio.
      verificacao.iniciar().catch(() => { /* refeita no próximo envio */ });
    } finally { setFase('livre'); }
  };

  return (
    <div className="flex min-h-screen flex-col">
      <Cabecalho />
      <main id="conteudo" tabIndex={-1} className="flex flex-1 items-start justify-center px-4 py-12">
        <div className="w-full max-w-xl">
          <p className="text-sm font-medium text-tinta-500">Portal das empresas</p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-[-0.01em] text-tinta-900">Pedir acesso</h1>
          <p className="mt-2 text-sm text-tinta-600">
            Para empresas cadastradas no CADEX. Cada pessoa pede o próprio acesso, com o e-mail corporativo: o mesmo
            domínio do e-mail que a empresa informou à SECONSER (por exemplo, nome@suaempresa.com.br). Se a empresa
            cadastrou um e-mail pessoal (Gmail, Hotmail e semelhantes), use exatamente esse e-mail. Cada empresa
            pode ter até {LIMITE_ACESSOS_EMPRESA} pessoas com acesso.
          </p>

          {enviado ? (
            <div className="mt-6 space-y-4">
              <Aviso tom="sucesso" titulo="Pedido recebido" role="status">
                Se os dados conferirem com o cadastro da empresa, a SECONSER analisa o pedido e envia a senha provisória
                ao e-mail informado, pelo e-mail institucional. No primeiro acesso, você cadastra a verificação em duas
                etapas no celular e troca a senha.
              </Aviso>
              <p className="text-sm text-tinta-600">
                Não recebeu resposta em alguns dias úteis? Confira com a sua empresa se o e-mail do cadastro está correto
                e fale com a SECONSER.
              </p>
              <p className="text-sm">
                <Link to="/empresa/entrar" className="font-medium text-marca-700 hover:underline">Voltar à entrada do portal</Link>
              </p>
            </div>
          ) : (
            <form className="cartao mt-6 grid gap-4 p-6" onSubmit={(e) => void enviar(e)} noValidate
                  onFocus={() => { verificacao.iniciar().catch(() => { /* refeita no envio */ }); }}>
              <Field label="CNPJ da empresa" required>
                <input className={`${inputClass} tabular`} inputMode="numeric" autoComplete="off" required
                       value={cnpj} onChange={(e) => setCnpj(formatCnpj(e.target.value))} placeholder="00.000.000/0000-00" />
              </Field>
              <Field label="Nome completo" required>
                <input className={inputClass} autoComplete="name" required maxLength={120}
                       value={nome} onChange={(e) => setNome(e.target.value)} />
              </Field>
              <Field label="Cargo na empresa" required>
                <input className={inputClass} autoComplete="organization-title" required maxLength={80}
                       value={cargo} onChange={(e) => setCargo(e.target.value)} />
              </Field>
              <Field label="E-mail corporativo" hint="A conta de acesso usa este e-mail. A senha provisória chega nele." required>
                <input className={inputClass} type="email" autoComplete="email" required maxLength={254}
                       value={email} onChange={(e) => setEmail(e.target.value)} />
              </Field>
              <SituacaoVerificacao estado={verificacao.estado} />
              <ErrorNote error={erro} />
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" disabled={busy}>{fase === 'verificando' ? 'Verificando…' : fase === 'enviando' ? 'Enviando…' : 'Enviar pedido'}</Button>
                <Link to="/empresa/entrar" className="text-sm font-medium text-marca-700 hover:underline">Já tenho acesso</Link>
              </div>
            </form>
          )}
        </div>
      </main>
      <Rodape />
    </div>
  );
}
