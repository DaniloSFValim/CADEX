import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Cabecalho } from '../components/Cabecalho';
import { Rodape } from '../components/Rodape';
import { Indicadores } from '../components/Indicadores';
import { PublicIcon } from '../components/PublicIcon';
import { GrupoServicos } from '../components/servicos/ListaServicos';
import { ErrorNote, inputClass, linkTexto } from '../components/ui';
import { buscarComunicacoesPublicas, hojeNiteroi, type ComunicacaoPublica } from '../lib/comunicacoesPublicas';
import { GRUPOS_SERVICO, agruparServicos } from '../lib/servicosPublicos';

/**
 * Serviços comunicados à Prefeitura (CISP) pelas empresas: o que acontece hoje, os próximos 15 dias e
 * os encerrados há pouco, em lista (o mapa sozinho não é lido por leitor de tela). A comunicação é
 * declaração da empresa, não licença: a página não tem endereço próprio por serviço nem histórico.
 * Mesmo desenho das consultas existentes: título com ícone e filtros num cartão como em "Empresas
 * executoras"; cartões iguais aos do "Agora na cidade". Nenhum ícone além desses padrões.
 */
export default function ConsultaServicos() {
  const [lista, setLista] = useState<ComunicacaoPublica[] | null>(null);
  const [erro, setErro] = useState<unknown>(null);
  const [termo, setTermo] = useState('');
  const [tipo, setTipo] = useState<'todos' | ComunicacaoPublica['tipo']>('todos');
  useEffect(() => { buscarComunicacoesPublicas().then(setLista).catch(setErro); }, []);
  const hoje = hojeNiteroi();
  const grupos = useMemo(() => agruparServicos(lista ?? [], hoje, termo, tipo), [lista, hoje, termo, tipo]);
  const filtrando = termo.trim() !== '' || tipo !== 'todos';

  return (
    <div className="flex min-h-svh flex-col">
      <Cabecalho />
      <main id="conteudo" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:py-8">
        <Link to="/" className={`${linkTexto} text-sm`}>← Início</Link>
        <header className="mt-4 flex items-start gap-4">
          <span className="grid h-12 w-12 flex-none place-items-center rounded-lg bg-marca-50 text-marca-700"><PublicIcon name="calendar" width={26} height={26} /></span>
          <div>
            <p className="text-sm font-medium text-tinta-500">Consulta pública</p>
            <h1 className="font-display text-2xl font-bold leading-tight text-tinta-900 sm:text-3xl">Serviços nas vias</h1>
            <p className="mt-1 max-w-2xl text-sm text-tinta-600">Serviços que as empresas comunicaram à Prefeitura (CISP) para trabalhar nas vias de Niterói. A comunicação é uma declaração da empresa; não é licença de obra.</p>
          </div>
        </header>

        {lista && (
          <div className="mt-6"><Indicadores colunas={3} itens={[
            { rotulo: 'Acontecendo hoje', valor: grupos.hoje.length },
            { rotulo: 'Nos próximos 15 dias', valor: grupos.proximos.length },
            { rotulo: 'Encerrados nos últimos dias', valor: grupos.recentes.length },
          ]} /></div>
        )}

        <form role="search" onSubmit={(e) => e.preventDefault()} className="mt-4 grid gap-4 rounded-lg border border-tinta-200 bg-white p-4 shadow-sm sm:grid-cols-[minmax(0,1fr)_220px]">
          <label className="relative flex flex-col gap-1.5 text-sm font-medium text-tinta-700">
            Buscar
            <PublicIcon name="search" className="pointer-events-none absolute bottom-3.5 left-3 text-tinta-400" />
            <input type="search" className={`${inputClass} py-3! pl-10! text-base!`} placeholder="Rua, bairro, empresa ou serviço"
                   value={termo} onChange={(e) => setTermo(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-tinta-700">
            Tipo
            <select className={`${inputClass} py-3! text-base!`} value={tipo} onChange={(e) => setTipo(e.target.value as typeof tipo)}>
              <option value="todos">Todos os tipos</option>
              <option value="programado">Serviços programados</option>
              <option value="emergencia">Emergências</option>
            </select>
          </label>
        </form>

        <div className="mt-8 flex flex-col gap-10" aria-live="polite">
          <ErrorNote error={erro} />
          {!lista && !erro && (
            <div aria-busy="true" aria-label="Carregando serviços" className="grid gap-3 motion-safe:animate-pulse md:grid-cols-2">
              {[0, 1, 2, 3].map((k) => <div key={k} className="h-40 rounded-lg bg-tinta-200/60" />)}
            </div>
          )}
          {lista && GRUPOS_SERVICO.map((g) => (
            <GrupoServicos key={g.valor} id={`servicos-${g.valor}`} titulo={g.titulo}
                           vazio={filtrando ? 'Nenhum serviço com esses filtros.' : g.vazio} itens={grupos[g.valor]} />
          ))}
          {lista && (
            <p className="text-sm text-tinta-600">
              Programados aparecem a partir de 15 dias antes do início e até 7 dias depois do fim; emergências, por 15 dias.
              Obras com licença estão em “Obras na cidade”.
            </p>
          )}
        </div>
      </main>
      <Rodape />
    </div>
  );
}
