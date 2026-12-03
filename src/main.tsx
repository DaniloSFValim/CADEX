import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from './lib/auth';
import { App } from './App';
import { EstadoConexao } from './components/EstadoConexao';
import { iniciarPwa } from './lib/pwa';
import { LimiteDeErro } from './components/LimiteDeErro';
import '@fontsource-variable/public-sans';
import './index.css';

void iniciarPwa().catch(() => { /* A aplicação continua online se a instalação falhar. */ });
const root = document.getElementById('root');
if (!root) throw new Error('Elemento raiz ausente');
ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <BrowserRouter>
      <LimiteDeErro>
        <AuthProvider>
          <EstadoConexao />
          <App />
        </AuthProvider>
      </LimiteDeErro>
    </BrowserRouter>
  </React.StrictMode>,
);
