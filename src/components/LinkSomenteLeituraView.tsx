import React, { useMemo } from 'react';
import { AlertTriangle, Eye, Moon, Sun } from 'lucide-react';
import {
  CelulaLeitura,
  SnapshotLeitura,
} from '../utils/linkSomenteLeitura';
import { capitalize } from '../utils/scheduleParser';

interface LinkSomenteLeituraViewProps {
  /** Null enquanto decodifica ou quando o link é malformado. */
  snapshot: SnapshotLeitura | null;
  erro: string | null;
  isDark: boolean;
  onToggleTema: () => void;
}

function formatarGeradoEm(iso: string): string {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return '';
  return data.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Página pública do link somente leitura: mostra apenas o retrato que
 * veio no link (uma turma ou um professor). Sem menu, sem edição, sem
 * cadastros e sem acesso às outras escolas — esta tela nem carrega os
 * dados salvos do sistema.
 */
export const LinkSomenteLeituraView: React.FC<LinkSomenteLeituraViewProps> = ({
  snapshot,
  erro,
  isDark,
  onToggleTema,
}) => {
  const porCelula = useMemo(() => {
    const mapa = new Map<string, CelulaLeitura[]>();
    snapshot?.celulas.forEach((c) => {
      const chave = `${c.dia}|${c.horario}`;
      const lista = mapa.get(chave) || [];
      lista.push(c);
      mapa.set(chave, lista);
    });
    return mapa;
  }, [snapshot]);

  // Janela (professor): horário vazio entre a primeira e a última aula
  // do dia, como na grade por professor do sistema.
  const janelas = useMemo(() => {
    const conjunto = new Set<string>();
    if (!snapshot || snapshot.tipo !== 'professor') return conjunto;
    snapshot.dias.forEach((_, dia) => {
      const ocupados = snapshot.celulas
        .filter((c) => c.dia === dia)
        .map((c) => c.horario);
      if (ocupados.length < 2) return;
      const min = Math.min(...ocupados);
      const max = Math.max(...ocupados);
      for (let h = min + 1; h < max; h += 1) {
        if (!ocupados.includes(h)) conjunto.add(`${dia}|${h}`);
      }
    });
    return conjunto;
  }, [snapshot]);

  const titulo = snapshot
    ? snapshot.tipo === 'turma'
      ? `Turma ${snapshot.alvo}`
      : capitalize(snapshot.alvo)
    : 'Grade somente leitura';

  const conteudoCelula = (celulas: CelulaLeitura[] | undefined, janela: boolean) => {
    if (!celulas?.length) {
      return janela ? (
        <span className="text-[11px] font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
          Janela
        </span>
      ) : (
        <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
          —
        </span>
      );
    }
    return (
      <ul className="space-y-1.5">
        {celulas.map((c, i) => (
          <li
            key={i}
            className={
              i > 0
                ? 'border-t border-dashed border-slate-200 dark:border-slate-700 pt-1.5'
                : ''
            }
          >
            <div className="font-semibold text-sm text-slate-900 dark:text-slate-100 break-words">
              {snapshot?.tipo === 'professor'
                ? c.principal
                : capitalize(c.principal)}
            </div>
            {c.detalhe && (
              <div className="text-[11px] text-slate-600 dark:text-slate-400 break-words">
                {c.detalhe}
              </div>
            )}
            {c.sala && (
              <div className="text-[11px] text-slate-500 dark:text-slate-400 break-words">
                {capitalize(c.sala)}
              </div>
            )}
          </li>
        ))}
      </ul>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors">
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800 pt-safe">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base sm:text-lg font-bold tracking-tight truncate">
                {titulo}
              </h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300">
                <Eye className="w-3 h-3" />
                Somente leitura
              </span>
            </div>
            {snapshot && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {[snapshot.escola, snapshot.anoLetivo || '']
                  .filter(Boolean)
                  .join(' · ')}
                {snapshot.tipo === 'professor' ? ' · grade do professor' : ' · grade da turma'}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onToggleTema}
            aria-label={isDark ? 'Ativar modo claro' : 'Ativar modo escuro'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{isDark ? 'Claro' : 'Escuro'}</span>
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-5 space-y-4 pb-safe">
        {erro && (
          <div
            role="alert"
            className="flex items-start gap-3 px-4 py-4 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 text-sm text-red-800 dark:text-red-200"
          >
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <strong className="block">Não foi possível abrir esta grade.</strong>
              <span>{erro}</span>
            </div>
          </div>
        )}

        {!erro && !snapshot && (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Abrindo a grade compartilhada…
          </p>
        )}

        {snapshot && (
          <>
            <div className="px-3.5 py-2.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
              Este link é um <strong>retrato da grade</strong> gerado em{' '}
              <strong className="tabular-nums">
                {formatarGeradoEm(snapshot.geradoEm)}
              </strong>
              . Ele não se atualiza sozinho: se a grade mudar, quem
              compartilhou precisa gerar um link novo. Total no retrato:{' '}
              <strong className="tabular-nums">
                {snapshot.celulas.length}{' '}
                {snapshot.celulas.length === 1 ? 'aula' : 'aulas'}
              </strong>
              .
            </div>

            {snapshot.celulas.length === 0 && (
              <p className="px-4 py-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-600 dark:text-slate-300">
                Nenhuma aula neste retrato — a grade estava vazia quando o
                link foi gerado.
              </p>
            )}

            {/* Mobile: um cartão por dia */}
            <div className="space-y-3 sm:hidden">
              {snapshot.dias.map((dia, diaIdx) => (
                <section
                  key={dia.nome}
                  aria-label={`Grade de ${dia.label}`}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
                >
                  <h2 className="px-3.5 py-2.5 text-sm font-semibold bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800">
                    {dia.label}
                  </h2>
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {snapshot.horarios.map((horario, horarioIdx) => {
                      const celulas = porCelula.get(`${diaIdx}|${horarioIdx}`);
                      const janela = janelas.has(`${diaIdx}|${horarioIdx}`);
                      return (
                        <li
                          key={horario.rotulo}
                          className={`flex gap-3 px-3.5 py-2.5 ${
                            janela ? 'bg-amber-50 dark:bg-amber-950/50' : ''
                          }`}
                        >
                          <div className="w-16 shrink-0">
                            <div className="font-semibold text-sm tabular-nums">
                              {horario.rotulo}
                            </div>
                            {horario.inicio && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                {horario.inicio}–{horario.fim}
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            {conteudoCelula(celulas, janela)}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>

            {/* Desktop: tabela dias × horários */}
            <div className="hidden sm:block overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <table className="w-full min-w-[42rem] border-collapse text-sm">
                <caption className="sr-only">
                  {`Grade semanal somente leitura: ${titulo}`}
                </caption>
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950/60 text-left">
                    <th
                      scope="col"
                      className="sticky left-0 z-10 border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap"
                    >
                      Horário
                    </th>
                    {snapshot.dias.map((dia) => (
                      <th
                        key={dia.nome}
                        scope="col"
                        className="border border-slate-200 dark:border-slate-800 px-2.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
                      >
                        {dia.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {snapshot.horarios.map((horario, horarioIdx) => (
                    <tr key={horario.rotulo}>
                      <th
                        scope="row"
                        className="sticky left-0 z-10 border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-left align-top whitespace-nowrap"
                      >
                        <span className="font-semibold text-sm tabular-nums">
                          {horario.rotulo}
                        </span>
                        {horario.inicio && (
                          <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400 tabular-nums">
                            {horario.inicio}–{horario.fim}
                          </span>
                        )}
                      </th>
                      {snapshot.dias.map((dia, diaIdx) => {
                        const celulas = porCelula.get(`${diaIdx}|${horarioIdx}`);
                        const janela = janelas.has(`${diaIdx}|${horarioIdx}`);
                        return (
                          <td
                            key={dia.nome}
                            className={`border border-slate-200 dark:border-slate-800 px-2 py-2 align-top ${
                              janela
                                ? 'bg-amber-50 dark:bg-amber-950/50'
                                : celulas?.length
                                  ? 'bg-white dark:bg-slate-900'
                                  : 'bg-slate-50/60 dark:bg-slate-950/40'
                            }`}
                          >
                            {conteudoCelula(celulas, janela)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400">
              Página somente leitura: não dá para editar a grade, ver
              cadastros nem outras escolas a partir deste link.
            </p>
          </>
        )}
      </main>
    </div>
  );
};
