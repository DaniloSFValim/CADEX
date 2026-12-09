import { Badge, Card, Empty, tabela, type Tom } from '../ui';
import {
  NIVEL_AVISO, ROTULO_ESTADO, dataHoraNiteroi, estadoAviso, type AvisoPublico, type EstadoAviso,
} from '../../lib/avisosPublicos';

const TOM_ESTADO: Record<EstadoAviso, Tom> = { no_ar: 'bom', programado: 'alerta', expirado: 'neutro', encerrado: 'neutro' };
const TOM_NIVEL: Record<AvisoPublico['nivel'], Tom> = { informativo: 'neutro', atencao: 'alerta', urgente: 'ruim' };

/** Lista dos avisos com a situação de cada um; editar e encerrar só enquanto não expirou. */
export function ListaAvisos({ avisos, onEditar, onEncerrar }: {
  avisos: AvisoPublico[]; onEditar: (a: AvisoPublico) => void; onEncerrar: (a: AvisoPublico) => void;
}) {
  if (avisos.length === 0) return <Card><Empty>Nenhum aviso publicado ainda.</Empty></Card>;
  const agora = new Date();
  return (
    <Card semPadding>
      <div className={tabela.moldura}>
        <table className={tabela.tabela}>
          <thead className={tabela.cabeca}>
            <tr>
              <th className={tabela.th}>Aviso</th>
              <th className={tabela.th}>Nível</th>
              <th className={tabela.th}>Período</th>
              <th className={tabela.th}>Situação</th>
              <th className={tabela.th}><span className="sr-only">Ações</span></th>
            </tr>
          </thead>
          <tbody>
            {avisos.map((a) => {
              const estado = estadoAviso(a, agora);
              const ativo = estado === 'no_ar' || estado === 'programado';
              return (
                <tr key={a.id} className={tabela.linha}>
                  <td className={tabela.td}>
                    <p className="font-semibold text-tinta-900">{a.titulo}</p>
                    <p className="line-clamp-2 max-w-md text-xs text-tinta-600">{a.texto}</p>
                  </td>
                  <td className={tabela.td}><Badge tom={TOM_NIVEL[a.nivel]}>{NIVEL_AVISO[a.nivel]}</Badge></td>
                  <td className={`${tabela.td} whitespace-nowrap text-xs text-tinta-700`}>
                    {dataHoraNiteroi(a.inicio)}<br />até {dataHoraNiteroi(a.fim)}
                  </td>
                  <td className={tabela.td}>
                    <Badge tom={TOM_ESTADO[estado]}>{ROTULO_ESTADO[estado]}</Badge>
                    {a.encerrado_em && <p className="mt-1 text-xs text-tinta-500">em {dataHoraNiteroi(a.encerrado_em)}</p>}
                  </td>
                  <td className={`${tabela.td} text-right`}>
                    {ativo && (
                      <div className="flex justify-end gap-3 text-sm font-semibold">
                        <button type="button" className="text-marca-700 hover:underline" onClick={() => onEditar(a)}
                                aria-label={`Editar o aviso ${a.titulo}`}>Editar</button>
                        <button type="button" className="text-baixa hover:underline" onClick={() => onEncerrar(a)}
                                aria-label={`Encerrar o aviso ${a.titulo}`}>Encerrar</button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
