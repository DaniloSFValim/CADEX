import { useEffect, useMemo, useState } from 'react';
import { BotoesExportar } from '../BotoesExportar';
import { Dialogo } from '../Dialogo';
import { Button, Card, ErrorNote, Field, Spinner, inputClass } from '../ui';
import { listarComunicacoes, type ComunicacaoServico } from '../../lib/comunicacoes';
import { hojeISO, nomeEmpresa, type Empresa } from '../../lib/empresas';
import type { LicencaComTrechos } from '../../lib/licencas';
import { ANOS_MAXIMOS, erroDoPeriodo, periodoPadrao, relatorioExecucao, type Periodo } from '../../lib/relatorioExecucao';

/** Relatório informativo do que a empresa executou num período (obras licenciadas, serviços e emergências). */
export function RelatorioExecucao({ empresa, licencas, todas }: {
  empresa: Empresa; licencas: LicencaComTrechos[]; todas: Empresa[];
}) {
  const [aberto, setAberto] = useState(false);
  return (
    <Card title="Relatório de obras e serviços executados"
          action={<Button variant="secondary" onClick={() => setAberto(true)}>Emitir relatório</Button>}>
      <p className="text-sm text-tinta-600">
        Obras licenciadas concluídas, serviços programados com execução confirmada e emergências atendidas
        num período de até {ANOS_MAXIMOS} anos, em PDF ou planilha. É informativo: sai dos registros do CADEX na hora.
      </p>
      {aberto && (
        <DialogoRelatorio empresa={empresa} licencas={licencas} todas={todas} onFechar={() => setAberto(false)} />
      )}
    </Card>
  );
}

function DialogoRelatorio({ empresa, licencas, todas, onFechar }: {
  empresa: Empresa; licencas: LicencaComTrechos[]; todas: Empresa[]; onFechar: () => void;
}) {
  const hoje = hojeISO();
  const [periodo, setPeriodo] = useState<Periodo>(() => periodoPadrao(hoje));
  const [comunicacoes, setComunicacoes] = useState<ComunicacaoServico[] | null>(null);
  const [erro, setErro] = useState<unknown>(null);

  useEffect(() => {
    let vivo = true;
    listarComunicacoes(empresa.id)
      .then((c) => { if (vivo) setComunicacoes(c); })
      .catch((e) => { if (vivo) setErro(e); });
    return () => { vivo = false; };
  }, [empresa.id]);

  const porId = useMemo(() => new Map(todas.map((e) => [e.id, e])), [todas]);
  const erroPeriodo = erroDoPeriodo(periodo);
  const relatorio = useMemo(
    () => (comunicacoes && !erroPeriodo
      ? relatorioExecucao(empresa, licencas, comunicacoes, periodo, hoje, porId)
      : null),
    [empresa, licencas, comunicacoes, periodo, hoje, porId, erroPeriodo],
  );

  return (
    <Dialogo aberto onFechar={onFechar} largura="max-w-2xl"
             titulo="Relatório de obras e serviços executados" descricao={nomeEmpresa(empresa)}>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="De" required>
            <input type="date" className={inputClass} value={periodo.de} max={periodo.ate || hoje}
                   onChange={(e) => setPeriodo((p) => ({ ...p, de: e.target.value }))} />
          </Field>
          <Field label="Até" required>
            <input type="date" className={inputClass} value={periodo.ate} max={hoje}
                   onChange={(e) => setPeriodo((p) => ({ ...p, ate: e.target.value }))} />
          </Field>
        </div>
        {erroPeriodo && <p role="alert" className="text-sm font-semibold text-baixa">{erroPeriodo}</p>}
        <p className="text-sm text-tinta-600">
          Entram a obra com conclusão registrada no período ou, sem ela, a licença cujo prazo terminou no período
          (com a empresa como executora ou subcontratada; licença cancelada não entra), o serviço programado com
          execução confirmada pela empresa e a emergência registrada.
        </p>
        <ErrorNote error={erro} />
        {!erro && !comunicacoes && <Spinner label="Carregando os serviços comunicados…" />}
        {relatorio && <BotoesExportar relatorio={relatorio} semMarkdown />}
      </div>
    </Dialogo>
  );
}
