import React from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, ArrowUpDown, Search } from 'lucide-react';
import { RegistroAula } from '../types/schedule';
import {
  DIA_CORES,
  getHorarioAula,
  getLabelDia,
  normalizar,
  ordemDiaIndex,
} from '../utils/scheduleParser';
import { ScheduleConflict } from './ConflictAuditPanel';

interface ScheduleGridProps {
  registros: RegistroAula[];
  turmasVisiveis: string[];
  diasUsados: string[];
  horariosUsados: string[];
  coresProf: Record<string, string>;
  isDark?: boolean;
  viewMode?: 'table' | 'cards';
  searchActive?: boolean;
  matchedKeys?: Set<string>;
  activeMatchKey?: string | null;
  matchedTurmas?: Set<string>;
  sortCol: 'dia' | 'horario';
  sortDir: 'asc' | 'desc';
  todayDia?: string | null;
  currentHorario?: string | null;
  conflictMap?: Map<string, ScheduleConflict[]>;
  /** Modo "Trocar aulas": células viram origem/destino da troca. */
  swapMode?: boolean;
  /** Chave (dia|horario|turma) da célula de origem já selecionada. */
  swapOriginKey?: string | null;
  onToggleSort: (col: 'dia' | 'horario') => void;
  onSelectCell: (cell: {
    dia: string;
    horario: string;
    turma: string;
    registro?: RegistroAula;
  }) => void;
  onResetFilters: () => void;
}

function lightenHex(hex: string, ratio = 0.45): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.substring(0, 2), 16) || 59;
  const g = parseInt(clean.substring(2, 4), 16) || 130;
  const b = parseInt(clean.substring(4, 6), 16) || 246;
  const lr = Math.round(r + (255 - r) * ratio);
  const lg = Math.round(g + (255 - g) * ratio);
  const lb = Math.round(b + (255 - b) * ratio);
  return `rgb(${lr}, ${lg}, ${lb})`;
}

export const ScheduleGrid: React.FC<ScheduleGridProps> = ({
  registros,
  turmasVisiveis,
  diasUsados,
  horariosUsados,
  coresProf,
  isDark = false,
  viewMode = 'table',
  searchActive = false,
  matchedKeys,
  activeMatchKey = null,
  matchedTurmas,
  sortCol,
  sortDir,
  todayDia = null,
  currentHorario = null,
  conflictMap,
  swapMode = false,
  swapOriginKey = null,
  onToggleSort,
  onSelectCell,
  onResetFilters,
}) => {
  const mapa: Record<string, Record<string, Record<string, RegistroAula>>> = {};
  registros.forEach((r) => {
    const dk = r.dia.trim();
    const hk = r.horario.trim();
    const tk = r.turma.trim();
    if (!mapa[dk]) mapa[dk] = {};
    if (!mapa[dk][hk]) mapa[dk][hk] = {};
    mapa[dk][hk][tk] = r;
  });

  if (diasUsados.length === 0 || horariosUsados.length === 0 || turmasVisiveis.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg py-16 px-6 text-center">
        <Search className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
        <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
          Nenhuma aula corresponde aos filtros selecionados.
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-4">
          Ajuste os filtros acima ou limpe tudo para exibir a grade completa.
        </p>
        <button
          type="button"
          onClick={onResetFilters}
          className="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors cursor-pointer"
        >
          Limpar filtros
        </button>
      </div>
    );
  }

  const getDiaIndex = (dia: string) => {
    const idx = ordemDiaIndex(dia);
    return idx >= 0 && idx < 999 ? idx % 7 : 0;
  };

  const renderSortIcon = (col: 'dia' | 'horario') => {
    if (sortCol !== col) return <ArrowUpDown className="w-3.5 h-3.5 opacity-60" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5" />
    );
  };

  const isTodayDia = (dia: string) =>
    Boolean(todayDia) && normalizar(dia) === normalizar(todayDia || '');

  const isCurrentSlot = (dia: string, hor: string) =>
    isTodayDia(dia) && Boolean(currentHorario) && hor.trim() === currentHorario?.trim();

  const getConflictSummary = (cellKey: string) => {
    const list = conflictMap?.get(cellKey);
    if (!list || list.length === 0) return null;
    return list
      .map((c) => {
        const turmas = c.ocorrencias.map((o) => o.turma).join(', ');
        return `Conflito de ${c.tipo}: ${c.recurso} (${turmas})`;
      })
      .join(' | ');
  };

  if (viewMode === 'cards') {
    return (
      <div className="space-y-4">
        {diasUsados.map((dia) => {
          const label = getLabelDia(dia);
          const diaColor = DIA_CORES[getDiaIndex(dia)] || DIA_CORES[0];
          const isHoje = isTodayDia(dia);

          return (
            <section
              key={dia}
              className={`bg-white dark:bg-slate-900 border rounded-lg overflow-hidden ${
                isHoje
                  ? 'border-blue-400 dark:border-blue-500 ring-1 ring-blue-400/40'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div
                className="px-3.5 py-2 flex items-center justify-between font-bold text-xs tracking-wider uppercase print-exact"
                style={{
                  backgroundColor: diaColor.bg,
                  color: diaColor.text,
                }}
              >
                <span className="inline-flex items-center gap-2">
                  {label}
                  {isHoje && (
                    <span className="px-1.5 py-0.5 rounded bg-white/25 text-white text-[10px] font-bold tracking-wider">
                      HOJE
                    </span>
                  )}
                </span>
                <span className="opacity-85 font-normal normal-case">
                  {horariosUsados.length} horário(s)
                </span>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {horariosUsados.map((hor) => {
                  const timeSlot = getHorarioAula(hor);
                  const isAgora = isCurrentSlot(dia, hor);
                  return (
                    <div
                      key={`${dia}-${hor}`}
                      className={`p-3 space-y-2 ${
                        isAgora ? 'bg-blue-50/70 dark:bg-blue-950/35' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-2 flex-wrap">
                          <span
                            className={`px-2 py-0.5 rounded border font-mono tabular-nums text-xs font-semibold ${
                              isAgora
                                ? 'bg-blue-600 border-blue-600 text-white'
                                : 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-300'
                            }`}
                          >
                            {hor} aula
                          </span>
                          {timeSlot.inicio !== '--:--' && (
                            <span className="font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400">
                              {timeSlot.inicio}–{timeSlot.fim}
                            </span>
                          )}
                          {isAgora && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/70 text-blue-800 dark:text-blue-200 text-[10px] font-bold uppercase tracking-wider">
                              <span className="w-1.5 h-1.5 rounded-full bg-blue-600 dark:bg-blue-300 animate-pulse" />
                              Agora
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                        {turmasVisiveis.map((turma) => {
                          const entry = mapa[dia]?.[hor]?.[turma];
                          const cellKey = `${dia.trim()}|${hor.trim()}|${turma.trim()}`;
                          const isMatched =
                            searchActive && Boolean(matchedKeys?.has(cellKey));
                          const isActiveMatch =
                            searchActive && activeMatchKey === cellKey;
                          const isTurmaHighlighted =
                            searchActive && Boolean(matchedTurmas?.has(turma));
                          const conflictText = getConflictSummary(cellKey);
                          const hasConflict = Boolean(conflictText);

                          const cardSearchClass = !searchActive
                            ? ''
                            : isActiveMatch
                            ? 'bg-amber-100/95 dark:bg-amber-900/55 ring-2 ring-amber-500 dark:ring-amber-400 border-amber-400 dark:border-amber-500'
                            : isMatched
                            ? 'bg-amber-50/90 dark:bg-amber-950/45 ring-2 ring-amber-400/80 dark:ring-amber-500/70 border-amber-300 dark:border-amber-600'
                            : 'opacity-30';

                          const isSwapOrigin =
                            swapMode && swapOriginKey === cellKey;
                          const cardConflictClass = isSwapOrigin
                            ? 'border-blue-500 dark:border-blue-400 ring-2 ring-blue-500/70 bg-blue-50/70 dark:bg-blue-950/40'
                            : hasConflict && !isActiveMatch
                              ? 'border-red-400 dark:border-red-600 ring-1 ring-red-400/50 bg-red-50/40 dark:bg-red-950/25'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90';

                          if (!entry) {
                            const isSwapTarget = swapMode && Boolean(swapOriginKey);
                            return (
                              <button
                                key={turma}
                                type="button"
                                onClick={() => onSelectCell({ dia, horario: hor, turma })}
                                className={`flex flex-col items-start gap-1 p-2 rounded-md border text-left transition-all cursor-pointer min-w-0 ${
                                  isSwapTarget
                                    ? 'border-dashed border-blue-400 dark:border-blue-600 bg-blue-50/60 dark:bg-blue-950/30 hover:bg-blue-100/70 dark:hover:bg-blue-950/60'
                                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 hover:bg-slate-100 dark:hover:bg-slate-800'
                                } ${searchActive ? 'opacity-30' : ''}`}
                              >
                                <span className="text-[10px] font-mono font-bold text-slate-400 dark:text-slate-500">
                                  {turma}
                                </span>
                                <span
                                  className={`text-xs ${
                                    isSwapTarget
                                      ? 'font-semibold text-blue-700 dark:text-blue-300'
                                      : 'text-slate-400 dark:text-slate-600'
                                  }`}
                                >
                                  {isSwapTarget ? 'Mover para cá' : '— Livre'}
                                </span>
                              </button>
                            );
                          }

                          const corHex = coresProf[entry.professor] || '#1d4ed8';
                          const textColor = isDark ? lightenHex(corHex, 0.5) : corHex;

                          return (
                            <button
                              key={turma}
                              type="button"
                              data-match-key={isMatched ? cellKey : undefined}
                              title={conflictText || undefined}
                              onClick={() =>
                                onSelectCell({
                                  dia,
                                  horario: hor,
                                  turma,
                                  registro: entry,
                                })
                              }
                              className={`flex flex-col items-start gap-1 p-2 rounded-md border text-left hover:border-blue-300 dark:hover:border-blue-700 transition-all cursor-pointer min-w-0 ${cardConflictClass} ${cardSearchClass}`}
                            >
                              <div className="flex items-center justify-between w-full gap-1">
                                <span
                                  className={`text-[10px] font-mono font-bold tracking-wider ${
                                    isTurmaHighlighted
                                      ? 'text-amber-700 dark:text-amber-300'
                                      : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {turma}
                                </span>
                                {isSwapOrigin ? (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-600 text-white text-[10px] font-bold uppercase tracking-wide">
                                    Origem
                                  </span>
                                ) : hasConflict ? (
                                  <span
                                    className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-red-700 dark:text-red-300"
                                    aria-label={conflictText || 'Conflito'}
                                  >
                                    <AlertTriangle className="w-3 h-3 text-red-600 dark:text-red-400" />
                                    Conflito
                                  </span>
                                ) : null}
                              </div>

                              {entry.tipo === 'especial' ? (
                                <span className="inline-block max-w-full px-1.5 py-0.5 rounded text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 leading-snug break-words">
                                  {entry.professor}
                                </span>
                              ) : entry.tipo === 'acepate' ? (
                                <span className="inline-block max-w-full px-1.5 py-0.5 rounded text-[11px] font-semibold bg-pink-50 dark:bg-pink-950/60 text-pink-800 dark:text-pink-300 border border-pink-200 dark:border-pink-800 break-words">
                                  {entry.professor}
                                </span>
                              ) : entry.tipo === 'substituicao' ? (
                                <span className="inline-block max-w-full px-1.5 py-0.5 rounded text-[11px] font-semibold bg-red-50 dark:bg-red-950/60 text-red-800 dark:text-red-300 border border-red-200 dark:border-red-800 break-words">
                                  {entry.professor}
                                </span>
                              ) : (
                                <span
                                  className="inline-block max-w-full px-1.5 py-0.5 rounded text-[11px] font-bold leading-snug break-words"
                                  style={{
                                    backgroundColor: isDark
                                      ? `${corHex}26`
                                      : `${corHex}16`,
                                    color: textColor,
                                    border: `1px solid ${corHex}${
                                      isDark ? '66' : '45'
                                    }`,
                                  }}
                                >
                                  {entry.professor}
                                </span>
                              )}

                              {entry.salaRef && (
                                <span className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight line-clamp-2 w-full">
                                  {entry.salaRef}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto max-w-full print-table-wrapper">
      <table className="w-full border-collapse text-xs sm:text-sm">
        <thead>
          <tr className="bg-slate-900 dark:bg-slate-950 text-white print-exact">
            <th
              onClick={() => onToggleSort('dia')}
              className="w-8 sm:w-10 px-1.5 sm:px-2 py-2.5 text-center font-semibold text-xs cursor-pointer select-none hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <span className="inline-flex items-center gap-1">
                Dia
                {renderSortIcon('dia')}
              </span>
            </th>
            <th
              onClick={() => onToggleSort('horario')}
              className="w-20 sm:w-24 px-2 sm:px-3 py-2.5 text-center font-semibold text-xs cursor-pointer select-none hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <span className="inline-flex items-center gap-1">
                Aula
                {renderSortIcon('horario')}
              </span>
            </th>
            {turmasVisiveis.map((turma) => {
              const isTurmaHighlighted =
                searchActive && Boolean(matchedTurmas?.has(turma));
              return (
                <th
                  key={turma}
                  className={`px-2 sm:px-3 py-2.5 text-center font-semibold text-xs tracking-wide whitespace-nowrap min-w-[96px] sm:min-w-[130px] transition-colors ${
                    isTurmaHighlighted
                      ? 'bg-amber-500/25 text-amber-200 border-b-2 border-amber-400'
                      : ''
                  }`}
                >
                  {turma}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {diasUsados.map((dia) => {
            const label = getLabelDia(dia);
            const diaColor = DIA_CORES[getDiaIndex(dia)] || DIA_CORES[0];
            const isHoje = isTodayDia(dia);

            return horariosUsados.map((hor, hIdx) => {
              const isFirstOfDay = hIdx === 0;
              const timeSlot = getHorarioAula(hor);
              const isAgora = isCurrentSlot(dia, hor);

              return (
                <tr
                  key={`${dia}-${hor}`}
                  className={`group transition-colors ${
                    isAgora
                      ? 'bg-blue-50/75 dark:bg-blue-950/35 hover:bg-blue-50 dark:hover:bg-blue-950/50'
                      : 'hover:bg-amber-50/40 dark:hover:bg-slate-800/50'
                  } ${
                    isFirstOfDay
                      ? 'border-t-2 border-slate-300 dark:border-slate-700'
                      : 'border-t border-slate-100 dark:border-slate-800'
                  }`}
                >
                  {isFirstOfDay && (
                    <td
                      rowSpan={horariosUsados.length}
                      className={`w-10 px-1 py-3 text-center font-bold text-xs tracking-wider select-none align-middle print-exact ${
                        isHoje ? 'ring-2 ring-inset ring-white/50' : ''
                      }`}
                      style={{
                        backgroundColor: diaColor.bg,
                        color: diaColor.text,
                        writingMode: 'vertical-rl',
                        textOrientation: 'mixed',
                        transform: 'rotate(180deg)',
                      }}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        {label}
                        {isHoje && (
                          <span className="no-print px-1 py-0.5 rounded bg-white/25 text-white text-[9px] font-bold tracking-widest">
                            HOJE
                          </span>
                        )}
                      </span>
                    </td>
                  )}

                  <td
                    className={`px-2.5 py-2 text-center border-r border-slate-200 dark:border-slate-800 align-middle whitespace-nowrap transition-colors print-exact ${
                      isAgora
                        ? 'bg-blue-600 text-white group-hover:bg-blue-700'
                        : 'bg-emerald-50/70 dark:bg-emerald-950/35 group-hover:bg-emerald-100/70 dark:group-hover:bg-emerald-950/60'
                    }`}
                  >
                    <div
                      className={`font-mono tabular-nums text-xs font-semibold ${
                        isAgora
                          ? 'text-white'
                          : 'text-emerald-900 dark:text-emerald-300'
                      }`}
                    >
                      {hor}
                    </div>
                    {timeSlot.inicio !== '--:--' && (
                      <div
                        className={`font-mono tabular-nums text-[11px] mt-0.5 ${
                          isAgora
                            ? 'text-blue-100'
                            : 'text-emerald-700/90 dark:text-emerald-400/80'
                        }`}
                      >
                        {timeSlot.inicio}–{timeSlot.fim}
                      </div>
                    )}
                    {isAgora && (
                      <div className="no-print mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-white/20 text-white text-[9px] font-bold uppercase tracking-wider">
                        <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                        Agora
                      </div>
                    )}
                  </td>

                  {turmasVisiveis.map((turma) => {
                    const entry = mapa[dia]?.[hor]?.[turma];
                    const cellKey = `${dia.trim()}|${hor.trim()}|${turma.trim()}`;
                    const isMatched =
                      searchActive && Boolean(matchedKeys?.has(cellKey));
                    const isActiveMatch =
                      searchActive && activeMatchKey === cellKey;
                    const conflictText = getConflictSummary(cellKey);
                    const hasConflict = Boolean(conflictText);

                    const searchCellClass = !searchActive
                      ? ''
                      : isActiveMatch
                      ? 'bg-amber-100/95 dark:bg-amber-900/55 ring-2 ring-inset ring-amber-500 dark:ring-amber-400 shadow-sm relative z-10'
                      : isMatched
                      ? 'bg-amber-50/90 dark:bg-amber-950/45 ring-2 ring-inset ring-amber-400/80 dark:ring-amber-500/70 relative z-10'
                      : 'opacity-25 hover:opacity-85 transition-opacity';

                    const isSwapOrigin = swapMode && swapOriginKey === cellKey;
                    const conflictCellClass = isSwapOrigin
                      ? 'bg-blue-50/90 dark:bg-blue-950/45 ring-2 ring-inset ring-blue-500 dark:ring-blue-400 relative z-10'
                      : hasConflict && !isActiveMatch
                        ? 'bg-red-50/75 dark:bg-red-950/35 ring-2 ring-inset ring-red-400/90 dark:ring-red-500/80 relative'
                        : '';

                    if (!entry) {
                      const isSwapTarget = swapMode && Boolean(swapOriginKey);
                      return (
                        <td
                          key={turma}
                          onClick={() => onSelectCell({ dia, horario: hor, turma })}
                          className={`px-2 py-2 border-r border-slate-100 dark:border-slate-800 text-center align-middle cursor-pointer transition-colors ${
                            isSwapTarget
                              ? 'bg-blue-50/70 dark:bg-blue-950/30 ring-1 ring-inset ring-blue-400 dark:ring-blue-600 hover:bg-blue-100/80 dark:hover:bg-blue-950/60'
                              : 'hover:bg-slate-100/70 dark:hover:bg-slate-800'
                          } ${searchActive ? 'opacity-25 hover:opacity-80' : ''}`}
                          title={
                            isSwapTarget
                              ? `${turma} · Mover a aula selecionada para cá`
                              : `${turma} · Clique para visualizar ou editar este horário`
                          }
                        >
                          <div className="inline-flex flex-col items-center gap-0.5">
                            <span className="text-[10px] font-mono font-semibold text-slate-400/80 dark:text-slate-600 leading-none select-none">
                              {turma}
                            </span>
                            <span
                              className={`text-xs select-none ${
                                isSwapTarget
                                  ? 'font-semibold text-blue-700 dark:text-blue-300'
                                  : 'text-slate-300 dark:text-slate-600'
                              }`}
                            >
                              {isSwapTarget ? 'Mover para cá' : '—'}
                            </span>
                          </div>
                        </td>
                      );
                    }

                    const corHex = coresProf[entry.professor] || '#1d4ed8';
                    const textColor = isDark ? lightenHex(corHex, 0.5) : corHex;
                    const baseTitle = `${turma} · ${
                      entry.textoOriginal ||
                      `${entry.professor}${entry.salaRef ? ` (${entry.salaRef})` : ''}`
                    }`;

                    return (
                      <td
                        key={turma}
                        data-match-key={isMatched ? cellKey : undefined}
                        onClick={() =>
                          onSelectCell({ dia, horario: hor, turma, registro: entry })
                        }
                        className={`px-2 py-1.5 border-r border-slate-100 dark:border-slate-800 text-center align-middle cursor-pointer transition-all ${conflictCellClass} ${searchCellClass}`}
                        title={conflictText ? `${conflictText} — ${baseTitle}` : baseTitle}
                      >
                        <div className="inline-flex flex-col items-center gap-0.5 max-w-[165px]">
                          <div className="inline-flex items-center gap-1">
                            <span className="text-[10px] font-mono font-bold tracking-wider text-slate-500 dark:text-slate-400 leading-none">
                              {turma}
                            </span>
                            {isSwapOrigin ? (
                              <span className="no-print px-1 py-px rounded bg-blue-600 text-white text-[9px] font-bold uppercase tracking-wide leading-none">
                                Origem
                              </span>
                            ) : hasConflict ? (
                              <AlertTriangle
                                className="no-print w-3 h-3 text-red-600 dark:text-red-400 shrink-0"
                                aria-label={conflictText || 'Conflito'}
                              />
                            ) : null}
                          </div>

                          {entry.tipo === 'especial' ? (
                            <span className="inline-block px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 leading-snug print-exact">
                              {entry.professor}
                            </span>
                          ) : entry.tipo === 'acepate' ? (
                            <span className="inline-block px-2 py-0.5 rounded text-[11px] font-semibold bg-pink-50 dark:bg-pink-950/60 text-pink-800 dark:text-pink-300 border border-pink-200 dark:border-pink-800 print-exact">
                              {entry.professor}
                            </span>
                          ) : entry.tipo === 'substituicao' ? (
                            <span className="inline-block px-2 py-0.5 rounded text-[11px] font-semibold bg-red-50 dark:bg-red-950/60 text-red-800 dark:text-red-300 border border-red-200 dark:border-red-800 print-exact">
                              {entry.professor}
                            </span>
                          ) : (
                            <span
                              className="inline-block px-2 py-0.5 rounded text-[11px] font-bold leading-snug print-exact"
                              style={{
                                backgroundColor: isDark ? `${corHex}26` : `${corHex}16`,
                                color: textColor,
                                border: `1px solid ${corHex}${isDark ? '66' : '45'}`,
                              }}
                            >
                              {entry.professor}
                            </span>
                          )}

                          {entry.salaRef && (
                            <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-full">
                              {entry.salaRef}
                            </span>
                          )}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              );
            });
          })}
        </tbody>
      </table>
    </div>
  );
};
