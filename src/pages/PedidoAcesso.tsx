import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Aviso } from '../components/Aviso';
import { Captcha } from '../components/acesso/Captcha';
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
  const [busy, setBusy] = useState(false);
  const [enviado, setEnviado] = useState(false);
  // O token do captcha vale uma vez: depois de cada envio, um captcha novo (troca a key).
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    const pedido = { cnpj, nome, cargo, email };
    const problema = validarPedido(pedido);
    if (problema) { setErro(problema); return; }
    if (!captcha) { setErro('Faça a verificação contra robôs antes de enviar.'); return; }
    setBusy(true);
    try {
      await solicitarAcesso(pedido, captcha);
      setEnviado(true);
    } catch (err) {
      setErro(err);
      setTentativa((t) => t + 1);
    } finally { setBusy(false); }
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
            <form className="cartao mt-6 grid gap-4 p-6" onSubmit={(e) => void enviar(e)} noValidate>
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
              <Captcha key={tentativa} onToken={setCaptcha} />
              <ErrorNote error={erro} />
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" disabled={busy}>{busy ? 'Enviando…' : 'Enviar pedido'}</Button>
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
