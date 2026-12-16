import { useState } from 'react';
import { Button, ErrorNote, Field, inputClass } from './ui';
import { SENHA_MINIMA } from '../lib/contas';
import { supabase } from '../lib/supabase';

/**
 * Troca de senha da própria conta, para servidor (Minha conta) e empresa (portal e primeiro acesso).
 * O Supabase recusa repetir a senha atual; na conta de empresa, trocar a senha provisória libera os dados.
 */
export function FormTrocarSenha({ rotuloBotao = 'Trocar senha', onTrocada }: {
  rotuloBotao?: string; onTrocada?: () => void;
}) {
  const [senha, setSenha] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [feito, setFeito] = useState(false);

  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null); setFeito(false);
        if (senha !== confirmacao) { setError('As duas senhas não são iguais.'); return; }
        setBusy(true);
        try {
          const { error: erro } = await supabase.auth.updateUser({ password: senha });
          if (erro) throw erro;
          setFeito(true); setSenha(''); setConfirmacao('');
          onTrocada?.();
        } catch (err) { setError(err); } finally { setBusy(false); }
      }}
    >
      <Field label="Nova senha" hint={`Pelo menos ${SENHA_MINIMA} caracteres.`} required>
        <input className={inputClass} type="password" autoComplete="new-password" required minLength={SENHA_MINIMA}
               value={senha} onChange={(e) => setSenha(e.target.value)} />
      </Field>
      <Field label="Repita a nova senha" required>
        <input className={inputClass} type="password" autoComplete="new-password" required minLength={SENHA_MINIMA}
               value={confirmacao} onChange={(e) => setConfirmacao(e.target.value)} />
      </Field>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Button type="submit" disabled={busy}>{busy ? 'Trocando…' : rotuloBotao}</Button>
        {feito && <span role="status" className="text-sm font-medium text-alta">Senha trocada.</span>}
        <ErrorNote error={error} />
      </div>
    </form>
  );
}
