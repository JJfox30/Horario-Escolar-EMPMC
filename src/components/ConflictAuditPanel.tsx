import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  DoorOpen,
  Filter,
  ShieldAlert,
  UserCheck,
  UserX,
} from 'lucide-react';
import { RegistroAula } from '../types/schedule';
import { capitalize } from '../utils/scheduleParser';
import {
  ConflitoGrade,
  detectarConflitosGrade,
} from '../utils/geradorHorario';

export type ScheduleConflict = ConflitoGrade;

/**
 * Detecção única de conflitos (professor/sala), compartilhada com o
 * Gerador: mesma semântica de blocos fixos e coletivos.
 */
export const detectScheduleConflicts = detectarConflitosGrade;

interface ConflictAuditPanelProps {
  registros: RegistroAula[];
  onFilterSlotInGrid?: (dia: string, horario: string) => void;
  onEditConflictCell?: (registro: RegistroAula) => void;
}

interface GradeConflictAlertProps {
  conflitos: ScheduleConflict[];
  onFilterSlotInGrid?: (dia: string, horario: string) => void;
  onEditConflictCell?: (registro: RegistroAula) => void;
}

/**
 * Alerta compacto no topo da aba Grade: só aparece quando há conflito,
 * lista dia/horário/tipo/quem/turmas e leva às células envolvidas.
 * Apenas sinaliza — não bloqueia a edição nem corrige nada.
 */
export const GradeConflictAlert: React.FC<GradeConflictAlertProps> = ({
  conflitos,
  onFilterSlotInGrid,
  onEditConflictCell,
}) => {
  const [aberto, setAberto] = useState(true);
  if (conflitos.length === 0) return null;
  const profCount = conflitos.filter((c) => c.tipo === 'professor').length;
  const salaCount = conflitos.length - profCount;

  return (
    <section
      className="bg-red-50/70 dark:bg-red-950/25 border border-red-200 dark:border-red-900/70 rounded-lg no-print"
      aria-label="Conflitos na grade"
    >
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-expanded={aberto}
        className="w-full flex flex-wrap items-center gap-2 px-3.5 py-2.5 text-left cursor-pointer"
      >
        <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
        <span className="text-sm font-semibold text-red-900 dark:text-red-200">
          {conflitos.length} conflito(s) na grade
        </span>
        <span className="text-xs text-red-700 dark:text-red-300">
          {profCount > 0 && `${profCount} de professor`}
          {profCount > 0 && salaCount > 0 && ' · '}
          {salaCount > 0 && `${salaCount} de sala`}
          {' — toque num item para ver as células'}
        </span>
        <ChevronDown
          className={`w-4 h-4 ml-auto text-red-600 dark:text-red-400 transition-transform ${aberto ? 'rotate-180' : ''}`}
        />
      </button>

      {aberto && (
        <ul className="px-3.5 pb-3 space-y-1.5">
          {conflitos.map((c) => (
            <li
              key={c.id}
              className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-md bg-white/80 dark:bg-slate-900/80 border border-red-100 dark:border-red-900/50 px-2.5 py-2"
            >
              <span
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide ${
                  c.tipo === 'professor'
                    ? 'bg-red-100 dark:bg-red-900/60 text-red-800 dark:text-red-200'
                    : 'bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200'
                }`}
              >
                {c.tipo === 'professor' ? (
                  <UserX className="w-3 h-3" />
                ) : (
                  <DoorOpen className="w-3 h-3" />
                )}
                {c.tipo === 'professor' ? 'Professor' : 'Sala'}
              </span>
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {c.recurso}
              </span>
              <span className="text-xs text-slate-600 dark:text-slate-300">
                {c.diaLabel}, {c.horario} aula{c.faixa ? ` (${c.faixa})` : ''}
              </span>
              <span className="flex flex-wrap gap-1">
                {c.ocorrencias.map((oc) => (
                  <button
                    key={`${oc.turma}-${oc.professor}`}
                    type="button"
                    onClick={() => onEditConflictCell?.(oc)}
                    title="Abrir esta aula na grade"
                    className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] text-slate-700 dark:text-slate-200 hover:border-blue-400 dark:hover:border-blue-600 transition-colors cursor-pointer"
                  >
                    <span className="font-mono font-bold">{oc.turma}</span>{' '}
                    {capitalize(oc.professor)}
                  </button>
                ))}
              </span>
              {onFilterSlotInGrid && (
                <button
                  type="button"
                  onClick={() => onFilterSlotInGrid(c.dia, c.horario)}
                  className="ml-auto inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 rounded hover:bg-blue-50 dark:hover:bg-blue-950/60 transition-colors cursor-pointer"
                >
                  <Filter className="w-3 h-3" />
                  Ver na grade
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export const ConflictAuditPanel: React.FC<ConflictAuditPanelProps> = ({
  registros,
  onFilterSlotInGrid,
  onEditConflictCell,
}) => {
  const [filterTipo, setFilterTipo] = useState<'todos' | 'professor' | 'sala'>('todos');

  const conflicts = useMemo(() => detectScheduleConflicts(registros), [registros]);

  const profCount = useMemo(
    () => conflicts.filter((c) => c.tipo === 'professor').length,
    [conflicts]
  );
  const salaCount = useMemo(
    () => conflicts.filter((c) => c.tipo === 'sala').length,
    [conflicts]
  );

  const visibleConflicts = useMemo(() => {
    if (filterTipo === 'todos') return conflicts;
    return conflicts.filter((c) => c.tipo === filterTipo);
  }, [conflicts, filterTipo]);

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-2.5">
          {conflicts.length === 0 ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <ShieldAlert className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          )}
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Auditoria de Conflitos
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Detecta automaticamente professores ou salas alocados em duas ou mais turmas diferentes no mesmo dia e horário.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFilterTipo('todos')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
              filterTipo === 'todos'
                ? 'bg-slate-900 dark:bg-blue-600 text-white border-slate-900 dark:border-blue-600'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            Todos ({conflicts.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterTipo('professor')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
              filterTipo === 'professor'
                ? 'bg-slate-900 dark:bg-blue-600 text-white border-slate-900 dark:border-blue-600'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            <UserX className="w-3.5 h-3.5" />
            Professores ({profCount})
          </button>
          <button
            type="button"
            onClick={() => setFilterTipo('sala')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
              filterTipo === 'sala'
                ? 'bg-slate-900 dark:bg-blue-600 text-white border-slate-900 dark:border-blue-600'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            <DoorOpen className="w-3.5 h-3.5" />
            Salas ({salaCount})
          </button>
        </div>
      </div>

      {/* Mini Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div
          className={`p-3 rounded-lg border ${
            profCount === 0
              ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/25'
              : 'border-red-200 dark:border-red-900/70 bg-red-50/70 dark:bg-red-950/30'
          }`}
        >
          <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            {profCount === 0 ? (
              <UserCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <UserX className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
            )}
            Conflitos de Professor
          </div>
          <div
            className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${
              profCount === 0
                ? 'text-emerald-700 dark:text-emerald-300'
                : 'text-red-700 dark:text-red-300'
            }`}
          >
            {profCount}
          </div>
        </div>

        <div
          className={`p-3 rounded-lg border ${
            salaCount === 0
              ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/25'
              : 'border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/30'
          }`}
        >
          <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            <DoorOpen
              className={`w-3.5 h-3.5 ${
                salaCount === 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            />
            Conflitos de Sala
          </div>
          <div
            className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${
              salaCount === 0
                ? 'text-emerald-700 dark:text-emerald-300'
                : 'text-amber-700 dark:text-amber-300'
            }`}
          >
            {salaCount}
          </div>
        </div>

        <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40">
          <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            <AlertOctagon className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            Registros Auditados
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
            {registros.length}
          </div>
        </div>
      </div>

      {visibleConflicts.length === 0 ? (
        <div className="px-4 py-6 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 text-center space-y-1">
          <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 mx-auto" />
          <p className="text-sm font-medium text-emerald-900 dark:text-emerald-200">
            {conflicts.length === 0
              ? 'Nenhum conflito de professor ou sala encontrado na grade atual.'
              : 'Nenhum conflito encontrado para o filtro selecionado.'}
          </p>
          <p className="text-xs text-emerald-700/80 dark:text-emerald-300/80">
            Todas as alocações simultâneas verificadas estão livres de sobreposição neste filtro.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {visibleConflicts.map((c) => {
            const isProf = c.tipo === 'professor';
            return (
              <div
                key={c.id}
                className={`rounded-lg border p-3.5 space-y-2.5 ${
                  isProf
                    ? 'border-red-200 dark:border-red-900/70 bg-red-50/50 dark:bg-red-950/25'
                    : 'border-amber-200 dark:border-amber-900/70 bg-amber-50/50 dark:bg-amber-950/25'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wide ${
                        isProf
                          ? 'bg-red-100 dark:bg-red-900/60 text-red-800 dark:text-red-200'
                          : 'bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200'
                      }`}
                    >
                      {isProf ? (
                        <UserX className="w-3 h-3" />
                      ) : (
                        <DoorOpen className="w-3 h-3" />
                      )}
                      {isProf ? 'Professor' : 'Sala'}
                    </span>
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {c.recurso}
                    </span>
                    <span className="text-xs font-mono text-slate-600 dark:text-slate-300">
                      · {c.diaLabel} · {c.horario} aula{c.faixa ? ` (${c.faixa})` : ''}
                    </span>
                  </div>

                  {onFilterSlotInGrid && (
                    <button
                      type="button"
                      onClick={() => onFilterSlotInGrid(c.dia, c.horario)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 dark:text-blue-300 bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded hover:bg-blue-50 dark:hover:bg-blue-950/60 transition-colors cursor-pointer"
                    >
                      <Filter className="w-3 h-3" />
                      Ver horário na grade
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {c.ocorrencias.map((oc) => (
                    <button
                      key={`${oc.turma}-${oc.professor}`}
                      type="button"
                      onClick={() => onEditConflictCell?.(oc)}
                      title="Clique para abrir detalhes ou editar esta aula na grade"
                      className="px-2.5 py-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-600 text-xs text-left transition-colors cursor-pointer"
                    >
                      <span className="font-mono font-bold text-slate-900 dark:text-slate-100 mr-1.5">
                        {oc.turma}
                      </span>
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {capitalize(oc.professor)}
                      </span>
                      {oc.salaRef && (
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 ml-1.5">
                          ({oc.salaRef})
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
