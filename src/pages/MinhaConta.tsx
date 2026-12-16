import { useState } from 'react';
import { FormTrocarSenha } from '../components/FormTrocarSenha';
import { Button, Card, ErrorNote, Titulo } from '../components/ui';
import { PAPEL_LABEL, useAuth } from '../lib/auth';

export default function MinhaConta() {
  const { servidor, session, mfa, signOutTodos } = useAuth();
  const [confirmarTodos, setConfirmarTodos] = useState(false);
  const [erroTodos, setErroTodos] = useState<unknown>(null);

  return (
    <>
      <Titulo titulo="Minha conta" />
      <div className="grid max-w-3xl gap-8">
        <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-3">
          <div><dt className="text-tinta-500">Nome</dt><dd className="font-medium text-tinta-900">{servidor?.nome}</dd></div>
          <div><dt className="text-tinta-500">E-mail</dt><dd className="font-medium text-tinta-900">{session?.user.email}</dd></div>
          <div><dt className="text-tinta-500">Cargo</dt><dd className="font-medium text-tinta-900">{servidor?.cargo ?? '—'}</dd></div>
          <div><dt className="text-tinta-500">Matrícula</dt><dd className="font-medium text-tinta-900">{servidor?.matricula ?? '—'}</dd></div>
          <div>
            <dt className="text-tinta-500">Perfil</dt>
            <dd className="font-medium text-tinta-900">
              {servidor ? PAPEL_LABEL[servidor.papel] : ''}{servidor?.administrador ? ', administrador de contas' : ''}
            </dd>
          </div>
          <div>
            <dt className="text-tinta-500">Verificação em duas etapas</dt>
            <dd className="font-medium text-tinta-900">
              {mfa?.cadastrada ? 'Ativa, com aplicativo autenticador' : mfa?.exigida ? 'Pendente' : 'Não exigida para o seu perfil'}
            </dd>
          </div>
        </dl>

        <Card title="Trocar senha">
          <FormTrocarSenha />
        </Card>

        <Card title="Sessões">
          <p className="text-sm text-tinta-600">
            A sessão encerra sozinha depois de 30 minutos sem uso e 12 horas depois do login. Se você deixou o
            CADEX aberto em outro computador ou celular, encerre todas as sessões; será preciso entrar de novo em
            todos eles, inclusive neste.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {confirmarTodos ? (
              <>
                <Button variant="danger" onClick={async () => {
                  setErroTodos(null);
                  try { await signOutTodos(); } catch (err) { setErroTodos(err); }
                }}>Confirmar: sair de todos</Button>
                <Button variant="secondary" onClick={() => setConfirmarTodos(false)}>Cancelar</Button>
              </>
            ) : (
              <Button variant="secondary" onClick={() => setConfirmarTodos(true)}>Sair de todos os dispositivos</Button>
            )}
            <ErrorNote error={erroTodos} />
          </div>
        </Card>
      </div>
    </>
  );
}
