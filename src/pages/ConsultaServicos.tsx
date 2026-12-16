import { useEffect, useMemo, useState } from 'react';
import { Cabecalho } from '../components/Cabecalho';
import { Rodape } from '../components/Rodape';
import { Indicadores } from '../components/Indicadores';
import { GrupoServicos } from '../components/servicos/ListaServicos';
import { ErrorNote, Titulo, inputClass } from '../components/ui';
import { buscarComunicacoesPublicas, hojeNiteroi, type ComunicacaoPublica } from '../lib/comunicacoesPublicas';
import { GRUPOS_SERVICO, agruparServicos } from '../lib/servicosPublicos';

/**
 * Serviços comunicados à Prefeitura (CISP) pelas empresas: o que acontece hoje, os próximos 15 dias e
 * os encerrados há pouco, em lista (o mapa sozinho não é lido por leitor de tela). A comunicação é
 * declaração da empresa, não licença: a página não tem endereço próprio por serviço nem histórico.
 */
export default function ConsultaServicos() {
  const [lista, setLista] = useState<ComunicacaoPublica[] | null>(null);
  const [erro, setErro] = useState<unknown>(null);
  const [termo, setTermo] = useState('');
  const [tipo, setTipo] = useState<'todos' | ComunicacaoPublica['tipo']>('todos');
  useEffect(() => { buscarComunicacoesPublicas().then(setLista).catch(setErro); }, []);
  const hoje = hojeNiteroi();
  const grupos = useMemo(() => agruparServicos(lista ?? [], hoje, termo, tipo), [lista, hoje, termo, tipo]);

  return (
    <div className="flex min-h-screen flex-col">
      <Cabecalho />
      <main id="conteudo" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 pb-10 pt-6">
        <Titulo
          trilha="Consulta pública"
          titulo="Serviços nas vias"
          descricao="Serviços que as empresas comunicaram à Prefeitura (CISP) para trabalhar nas vias de Niterói. A comunicação é uma declaração da empresa; não é licença de obra."
        />
        <ErrorNote error={erro} />
        {!lista && !erro && <p aria-busy="true" className="text-sm text-tinta-600">Carregando os serviços…</p>}
        {lista && (
          <div className="flex flex-col gap-10">
            <Indicadores colunas={3} itens={[
              { rotulo: 'Acontecendo hoje', valor: grupos.hoje.length },
              { rotulo: 'Nos próximos 15 dias', valor: grupos.proximos.length },
              { rotulo: 'Encerrados nos últimos dias', valor: grupos.recentes.length },
            ]} />
            <form role="search" onSubmit={(e) => e.preventDefault()} className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm font-medium text-tinta-700">
                Buscar por rua, bairro, empresa ou serviço
                <input type="search" value={termo} onChange={(e) => setTermo(e.target.value)} className={inputClass} />
              </label>
              <label className="flex flex-col gap-1 text-sm font-medium text-tinta-700">
                Tipo
                <select value={tipo} onChange={(e) => setTipo(e.target.value as typeof tipo)} className={`${inputClass} min-w-[12rem]`}>
                  <option value="todos">Todos</option>
                  <option value="programado">Serviços programados</option>
                  <option value="emergencia">Emergências</option>
                </select>
              </label>
            </form>
            {GRUPOS_SERVICO.map((g) => (
              <GrupoServicos key={g.valor} id={`servicos-${g.valor}`} titulo={g.titulo} vazio={termo || tipo !== 'todos' ? 'Nenhum serviço com esses filtros.' : g.vazio} itens={grupos[g.valor]} />
            ))}
            <p className="text-sm text-tinta-600">
              Programados aparecem a partir de 15 dias antes do início e até 7 dias depois do fim; emergências, por 15 dias.
              Obras com licença estão em “Obras na cidade”.
            </p>
          </div>
        )}
      </main>
      <Rodape />
    </div>
  );
}
