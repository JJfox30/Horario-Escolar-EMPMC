import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, ArrowUpDown, CheckCircle2 } from 'lucide-react';
import {
  ComparacaoGrupo,
  ComparacaoPrevia,
  ComparacaoProfessor,
} from '../utils/compararPrevia';

/*
 * Painel "Prévia × grade atual" do Gerador: somente leitura, aparece
 * depois de gerar a prévia e antes de aplicar, para a decisão ser com
 * o impacto na mesa (quantas aulas mudam, de quem, de qual turma,
 * conflitos e janelas antes × depois). Nada aqui altera a grade.
 */

type ChaveOrdenacao =
  | 'rotulo'
  | 'mudam'
  | 'permanecem'
  | 'totalAtual'
  | 'percentualMudam'
  | 'janelasDepois';

interface Ordenacao {
  chave: ChaveOrdenacao;
  crescente: boolean;
}

function ordenar<T extends ComparacaoGrupo>(
  lista: T[],
  ordenacao: Ordenacao
): T[] {
  const sinal = ordenacao.crescente ? 1 : -1;
  return [...lista].sort((a, b) => {
    const va = a[ordenacao.chave as keyof ComparacaoGrupo];
    const vb = b[ordenacao.chave as keyof ComparacaoGrupo];
    const cmp =
      typeof va === 'string' && typeof vb === 'string'
        ? va.localeCompare(vb, 'pt-BR', { numeric: true })
        : Number(va ?? 0) - Number(vb ?? 0);
    return (
      sinal * cmp || a.rotulo.localeCompare(b.rotulo, 'pt-BR', { numeric: true })
    );
  });
}

const CabecalhoOrdenavel: React.FC<{
  rotulo: string;
  chave: ChaveOrdenacao;
  ordenacao: Ordenacao;
  onOrdenar: (chave: ChaveOrdenacao) => void;
  numerico?: boolean;
}> = ({ rotulo, chave, ordenacao, onOrdenar, numerico }) => {
  const ativo = ordenacao.chave === chave;
  return (
    <th
      aria-sort={
        ativo ? (ordenacao.crescente ? 'ascending' : 'descending') : undefined
      }
      className="border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5"
    >
      <button
        type="button"
        onClick={() => onOrdenar(chave)}
        className={`inline-flex items-center gap-1 font-semibold cursor-pointer ${
          numerico ? 'flex-row-reverse' : ''
        } ${
          ativo
            ? 'text-blue-700 dark:text-blue-300'
            : 'text-slate-700 dark:text-slate-200'
        }`}
        aria-label={`Ordenar por ${rotulo}`}
      >
        {rotulo}
        <ArrowUpDown className="w-3.5 h-3.5 shrink-0" />
        {ativo && <span aria-hidden="true">{ordenacao.crescente ? '↑' : '↓'}</span>}
      </button>
    </th>
  );
};

function useOrdenacao(inicial: Ordenacao) {
  const [ordenacao, setOrdenacao] = useState<Ordenacao>(inicial);
  const alternar = (chave: ChaveOrdenacao) =>
    setOrdenacao((atual) =>
      atual.chave === chave
        ? { chave, crescente: !atual.crescente }
        : { chave, crescente: chave === 'rotulo' }
    );
  return { ordenacao, alternar };
}

const BarraMudanca: React.FC<{ percentual: number }> = ({ percentual }) => (
  <span
    className="block h-1.5 mt-1 rounded bg-slate-200 dark:bg-slate-700 overflow-hidden"
    aria-hidden="true"
  >
    <span
      className="block h-full bg-amber-500 dark:bg-amber-400"
      style={{ width: `${Math.min(100, Math.max(0, percentual))}%` }}
    />
  </span>
);

interface LinhaAntesDepois {
  rotulo: string;
  antes: number;
  depois: number;
  detalhe?: string;
}

const TabelaAntesDepois: React.FC<{ linhas: LinhaAntesDepois[] }> = ({
  linhas,
}) => (
  <div className="overflow-x-auto">
    <table className="min-w-full text-xs sm:text-sm border-collapse">
      <thead>
        <tr>
          {['', 'Grade atual', 'Prévia', 'Diferença'].map((titulo, i) => (
            <th
              key={titulo || i}
              className={`border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5 font-semibold text-slate-700 dark:text-slate-200 ${
                i === 0 ? 'text-left' : 'text-right'
              }`}
            >
              {titulo}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {linhas.map((linha) => {
          const diferenca = linha.depois - linha.antes;
          return (
            <tr key={linha.rotulo}>
              <th className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-left font-medium text-slate-800 dark:text-slate-200">
                {linha.rotulo}
                {linha.detalhe && (
                  <span className="block text-xs font-normal text-slate-500 dark:text-slate-400">
                    {linha.detalhe}
                  </span>
                )}
              </th>
              <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right text-slate-800 dark:text-slate-200">
                {linha.antes}
              </td>
              <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right font-semibold text-slate-900 dark:text-slate-100">
                {linha.depois}
              </td>
              <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right">
                <span
                  className={`px-1.5 py-0.5 rounded text-xs font-semibold ${
                    diferenca < 0
                      ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-200'
                      : diferenca > 0
                        ? 'bg-red-100 dark:bg-red-950 text-red-800 dark:text-red-200'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {diferenca > 0 ? `+${diferenca}` : diferenca}
                </span>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);

interface ComparacaoPreviaPanelProps {
  comparacao: ComparacaoPrevia;
  destacarAlteradas: boolean;
  onChangeDestacarAlteradas: (destacar: boolean) => void;
}

export const ComparacaoPreviaPanel: React.FC<ComparacaoPreviaPanelProps> = ({
  comparacao,
  destacarAlteradas,
  onChangeDestacarAlteradas,
}) => {
  const [soQuemMuda, setSoQuemMuda] = useState(false);
  const ordemProfessor = useOrdenacao({ chave: 'mudam', crescente: false });
  const ordemTurma = useOrdenacao({ chave: 'rotulo', crescente: true });

  const professores = useMemo(
    () =>
      ordenar(
        soQuemMuda
          ? comparacao.porProfessor.filter((p) => p.mudam > 0)
          : comparacao.porProfessor,
        ordemProfessor.ordenacao
      ),
    [comparacao.porProfessor, soQuemMuda, ordemProfessor.ordenacao]
  );
  const turmas = useMemo(
    () =>
      ordenar(
        soQuemMuda
          ? comparacao.porTurma.filter((t) => t.mudam > 0)
          : comparacao.porTurma,
        ordemTurma.ordenacao
      ),
    [comparacao.porTurma, soQuemMuda, ordemTurma.ordenacao]
  );

  const pct = (valor: number) =>
    `${valor.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}%`;

  const cartoes = [
    {
      rotulo: 'Aulas que mudam de lugar',
      valor: `${comparacao.mudam} de ${comparacao.totalAtual}`,
      detalhe: pct(comparacao.percentualMudam),
      destaque: comparacao.mudam > 0,
    },
    {
      rotulo: 'Aulas que permanecem',
      valor: `${comparacao.permanecem} de ${comparacao.totalAtual}`,
      detalhe: pct(100 - comparacao.percentualMudam),
      destaque: false,
    },
    {
      rotulo: 'Células alteradas na tabela',
      valor: `${comparacao.celulasAlteradas.length} de ${comparacao.totalCelulas}`,
      detalhe:
        comparacao.celulasAlteradasSoSala > 0
          ? `${comparacao.celulasAlteradasSoSala} só troca(m) de sala, sem mudar de lugar`
          : 'turma × dia × horário',
      destaque: false,
    },
    {
      rotulo: 'Blocos fixos alterados',
      valor: `${comparacao.fixosAlterados} de ${comparacao.totalFixosAtual}`,
      detalhe: 'devem ficar onde estão',
      destaque: comparacao.fixosAlterados > 0,
    },
  ];

  return (
    <div className="border border-blue-200 dark:border-blue-900 bg-blue-50/60 dark:bg-blue-950/30 rounded-lg p-3 sm:p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <ArrowLeftRight className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          Prévia × grade atual
        </h4>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          Somente leitura — nada muda até aplicar
        </span>
      </div>

      {comparacao.mudam === 0 &&
      comparacao.adicionadas === 0 &&
      comparacao.removidas === 0 ? (
        <p className="text-sm text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          A prévia é igual à grade atual: nenhuma aula regular muda de
          lugar.
        </p>
      ) : (
        <p className="text-sm text-slate-700 dark:text-slate-300">
          Se aplicar,{' '}
          <strong>
            {comparacao.mudam} aula(s) regular(es) mudam de dia/horário
          </strong>{' '}
          ({pct(comparacao.percentualMudam)}) e {comparacao.permanecem}{' '}
          ficam exatamente onde estão.
        </p>
      )}
      {(comparacao.adicionadas > 0 || comparacao.removidas > 0) && (
        <p className="text-sm text-amber-700 dark:text-amber-300">
          Atenção: a prévia tem {comparacao.totalPrevia} aula(s) regular(es)
          contra {comparacao.totalAtual} na grade atual
          {comparacao.adicionadas > 0 &&
            ` (${comparacao.adicionadas} a mais)`}
          {comparacao.removidas > 0 &&
            ` (${comparacao.removidas} a menos — não couberam ou a carga mudou)`}
          .
        </p>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {cartoes.map((cartao) => (
          <div
            key={cartao.rotulo}
            className={`rounded-md border px-3 py-2 ${
              cartao.destaque
                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
            }`}
          >
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {cartao.rotulo}
            </p>
            <p className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
              {cartao.valor}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {cartao.detalhe}
            </p>
          </div>
        ))}
      </div>

      <TabelaAntesDepois
        linhas={[
          {
            rotulo: 'Conflitos de professor',
            antes: comparacao.conflitosProfessorAntes,
            depois: comparacao.conflitosProfessorDepois,
            detalhe: 'professor em 2+ turmas no mesmo horário',
          },
          {
            rotulo: 'Choques de sala',
            antes: comparacao.conflitosSalaAntes,
            depois: comparacao.conflitosSalaDepois,
            detalhe: 'sala em 2+ turmas no mesmo horário',
          },
          {
            rotulo: 'Indisponibilidade violada',
            antes: comparacao.indisponibilidadeAntes,
            depois: comparacao.indisponibilidadeDepois,
            detalhe: `aulas regulares ${comparacao.indisponibilidadeRegularAntes} → ${comparacao.indisponibilidadeRegularDepois} · blocos fixos citados ${comparacao.indisponibilidadeFixoAntes} → ${comparacao.indisponibilidadeFixoDepois}`,
          },
          {
            rotulo: 'Janelas de professores',
            antes: comparacao.janelasAntes,
            depois: comparacao.janelasDepois,
            detalhe: 'horário vazio entre a 1ª e a última aula do dia',
          },
        ]}
      />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-700 dark:text-slate-200">
        <label className="inline-flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={destacarAlteradas}
            onChange={(e) => onChangeDestacarAlteradas(e.target.checked)}
            className="w-4 h-4 accent-blue-600"
          />
          Destacar células alteradas na tabela da prévia
        </label>
        <label className="inline-flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={soQuemMuda}
            onChange={(e) => setSoQuemMuda(e.target.checked)}
            className="w-4 h-4 accent-blue-600"
          />
          Só quem muda
        </label>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          Toque no título de uma coluna para ordenar.
        </span>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="overflow-x-auto">
          <table className="min-w-full text-xs sm:text-sm border-collapse">
            <caption className="text-left font-semibold text-slate-800 dark:text-slate-200 pb-1.5">
              Por professor
            </caption>
            <thead>
              <tr>
                <CabecalhoOrdenavel
                  rotulo="Professor"
                  chave="rotulo"
                  ordenacao={ordemProfessor.ordenacao}
                  onOrdenar={ordemProfessor.alternar}
                />
                <CabecalhoOrdenavel
                  rotulo="Mudam"
                  chave="mudam"
                  ordenacao={ordemProfessor.ordenacao}
                  onOrdenar={ordemProfessor.alternar}
                  numerico
                />
                <CabecalhoOrdenavel
                  rotulo="Ficam"
                  chave="permanecem"
                  ordenacao={ordemProfessor.ordenacao}
                  onOrdenar={ordemProfessor.alternar}
                  numerico
                />
                <CabecalhoOrdenavel
                  rotulo="Total"
                  chave="totalAtual"
                  ordenacao={ordemProfessor.ordenacao}
                  onOrdenar={ordemProfessor.alternar}
                  numerico
                />
                <CabecalhoOrdenavel
                  rotulo="Janelas"
                  chave="janelasDepois"
                  ordenacao={ordemProfessor.ordenacao}
                  onOrdenar={ordemProfessor.alternar}
                  numerico
                />
              </tr>
            </thead>
            <tbody>
              {professores.map((professor: ComparacaoProfessor) => (
                <tr key={professor.chave}>
                  <th className="border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-left font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap sticky left-0">
                    {professor.rotulo}
                    {professor.rotulos.length > 1 && (
                      <span className="block text-xs font-normal text-slate-500 dark:text-slate-400">
                        {professor.rotulos.slice(1).join(', ')}
                      </span>
                    )}
                  </th>
                  <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right text-slate-800 dark:text-slate-200">
                    <strong>{professor.mudam}</strong>{' '}
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      ({pct(professor.percentualMudam)})
                    </span>
                    <BarraMudanca percentual={professor.percentualMudam} />
                  </td>
                  <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right text-slate-800 dark:text-slate-200">
                    {professor.permanecem}
                  </td>
                  <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right text-slate-800 dark:text-slate-200">
                    {professor.totalAtual}
                    {professor.totalPrevia !== professor.totalAtual &&
                      ` → ${professor.totalPrevia}`}
                  </td>
                  <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right whitespace-nowrap text-slate-800 dark:text-slate-200">
                    {professor.janelasAntes} → {professor.janelasDepois}
                  </td>
                </tr>
              ))}
              {professores.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="border border-slate-200 dark:border-slate-700 px-2 py-2 text-slate-500 dark:text-slate-400"
                  >
                    Nenhum professor muda de horário nesta prévia.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full text-xs sm:text-sm border-collapse">
            <caption className="text-left font-semibold text-slate-800 dark:text-slate-200 pb-1.5">
              Por turma
            </caption>
            <thead>
              <tr>
                <CabecalhoOrdenavel
                  rotulo="Turma"
                  chave="rotulo"
                  ordenacao={ordemTurma.ordenacao}
                  onOrdenar={ordemTurma.alternar}
                />
                <CabecalhoOrdenavel
                  rotulo="Mudam"
                  chave="mudam"
                  ordenacao={ordemTurma.ordenacao}
                  onOrdenar={ordemTurma.alternar}
                  numerico
                />
                <CabecalhoOrdenavel
                  rotulo="Ficam"
                  chave="permanecem"
                  ordenacao={ordemTurma.ordenacao}
                  onOrdenar={ordemTurma.alternar}
                  numerico
                />
                <CabecalhoOrdenavel
                  rotulo="Total"
                  chave="totalAtual"
                  ordenacao={ordemTurma.ordenacao}
                  onOrdenar={ordemTurma.alternar}
                  numerico
                />
                <CabecalhoOrdenavel
                  rotulo="% mudam"
                  chave="percentualMudam"
                  ordenacao={ordemTurma.ordenacao}
                  onOrdenar={ordemTurma.alternar}
                  numerico
                />
              </tr>
            </thead>
            <tbody>
              {turmas.map((turma) => (
                <tr key={turma.chave}>
                  <th className="border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-left font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap sticky left-0">
                    {turma.rotulo}
                  </th>
                  <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right text-slate-800 dark:text-slate-200">
                    <strong>{turma.mudam}</strong>
                    <BarraMudanca percentual={turma.percentualMudam} />
                  </td>
                  <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right text-slate-800 dark:text-slate-200">
                    {turma.permanecem}
                  </td>
                  <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right text-slate-800 dark:text-slate-200">
                    {turma.totalAtual}
                    {turma.totalPrevia !== turma.totalAtual &&
                      ` → ${turma.totalPrevia}`}
                  </td>
                  <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right text-slate-800 dark:text-slate-200">
                    {pct(turma.percentualMudam)}
                  </td>
                </tr>
              ))}
              {turmas.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="border border-slate-200 dark:border-slate-700 px-2 py-2 text-slate-500 dark:text-slate-400"
                  >
                    Nenhuma turma muda de horário nesta prévia.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
        Como a conta é feita: aulas do mesmo professor na mesma turma são
        comparadas pelo conjunto de dia/horários — o que coincide
        permanece, o resto muda de lugar. Blocos fixos não entram na conta
        de aulas que mudam. Na tabela da prévia, célula destacada mostra
        no título o que havia antes.
      </p>
    </div>
  );
};
