import React, { useEffect, useMemo } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock,
  Filter,
  Users,
  X,
} from 'lucide-react';
import { RegistroAula } from '../types/schedule';
import {
  capitalize,
  getLabelDia,
  normalizar,
  ORDEM_DIAS_PLAN,
} from '../utils/scheduleParser';

interface ProfessorWorkloadModalProps {
  professor: string | null;
  registros: RegistroAula[];
  corProf?: string;
  limiteAulas: number;
  onClose: () => void;
  onFilterInGrid?: (professor: string) => void;
}

function formatHorasRelogio(aulas: number): string {
  const totalMin = aulas * 50;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m > 0 ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
}

export const ProfessorWorkloadModal: React.FC<ProfessorWorkloadModalProps> = ({
  professor,
  registros,
  corProf = '#2563eb',
  limiteAulas,
  onClose,
  onFilterInGrid,
}) => {
  useEffect(() => {
    if (!professor) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [professor, onClose]);

  const summary = useMemo(() => {
    if (!professor) return null;
    const aulas = registros.filter(
      (r) => r.tipo === 'regular' && r.professor === professor
    );

    const porTurma: Record<string, number> = {};
    const porDia: Record<string, number> = {};
    const salas = new Set<string>();

    aulas.forEach((a) => {
      porTurma[a.turma] = (porTurma[a.turma] || 0) + 1;
      const diaLabel = getLabelDia(a.dia);
      porDia[diaLabel] = (porDia[diaLabel] || 0) + 1;
      if (a.salaRef) salas.add(a.salaRef);
    });

    const turmasOrdenadas = Object.entries(porTurma).sort((a, b) =>
      a[0].localeCompare(b[0])
    );

    const diasOrdenados = ORDEM_DIAS_PLAN.map((d) => getLabelDia(d))
      .filter((label) => porDia[label])
      .map((label) => ({ label, count: porDia[label] }));

    // Include any non-standard day labels if present
    Object.keys(porDia).forEach((label) => {
      if (!diasOrdenados.some((d) => normalizar(d.label) === normalizar(label))) {
        diasOrdenados.push({ label, count: porDia[label] });
      }
    });

    const total = aulas.length;
    const limite = Math.max(1, limiteAulas);
    const diferenca = total - limite;
    const percentual = Math.round((total / limite) * 100);
    const status: 'sobrecarga' | 'atencao' | 'normal' =
      total > limite
        ? 'sobrecarga'
        : total >= Math.max(1, limite - 1)
        ? 'atencao'
        : 'normal';

    return {
      total,
      limite,
      diferenca,
      percentual,
      status,
      turmasOrdenadas,
      diasOrdenados,
      salas: Array.from(salas),
    };
  }, [professor, registros, limiteAulas]);

  if (!professor || !summary) return null;

  const progressWidth = Math.min(100, summary.percentual);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 dark:bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="prof-workload-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-3.5 h-3.5 rounded-sm shrink-0"
              style={{ backgroundColor: corProf }}
            />
            <div className="min-w-0">
              <h3
                id="prof-workload-title"
                className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate"
              >
                Resumo de Carga — {capitalize(professor)}
              </h3>
              {summary.salas.length > 0 && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {summary.salas.join(' · ')}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar resumo"
            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Actual vs Dispatch Limit Comparison */}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <Clock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                Carga Horária Atual
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {summary.total} {summary.total === 1 ? 'aula' : 'aulas'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {formatHorasRelogio(summary.total)}/semana (50 min)
              </div>
            </div>

            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Limite (Despacho)
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {summary.limite} {summary.limite === 1 ? 'aula' : 'aulas'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {formatHorasRelogio(summary.limite)}/semana máx.
              </div>
            </div>
          </div>

          {/* Progress Bar + Status */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-600 dark:text-slate-300">
                Ocupação frente ao limite
              </span>
              <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                {summary.percentual}% ({summary.total}/{summary.limite})
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  summary.status === 'sobrecarga'
                    ? 'bg-red-600'
                    : summary.status === 'atencao'
                    ? 'bg-amber-500'
                    : 'bg-emerald-600'
                }`}
                style={{ width: `${progressWidth}%` }}
              />
            </div>

            <div
              className={`px-3 py-2 rounded-md border text-xs font-medium flex items-center gap-2 ${
                summary.status === 'sobrecarga'
                  ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
                  : summary.status === 'atencao'
                  ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300'
              }`}
            >
              {summary.status === 'sobrecarga' ? (
                <>
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    Sobrecarga: <strong>+{summary.diferenca}</strong>{' '}
                    {summary.diferenca === 1 ? 'aula acima' : 'aulas acima'} do limite configurado.
                  </span>
                </>
              ) : summary.status === 'atencao' ? (
                <>
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    {summary.diferenca === 0
                      ? 'Exatamente no limite definido na configuração de despacho.'
                      : 'Próximo ao limite (1 aula restante de margem).'}
                  </span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    Dentro do limite: margem de{' '}
                    <strong>{Math.abs(summary.diferenca)}</strong>{' '}
                    {Math.abs(summary.diferenca) === 1 ? 'aula disponível' : 'aulas disponíveis'}.
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Breakdown by Turma & Day */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-slate-100 dark:border-slate-800">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                <Users className="w-3.5 h-3.5 text-slate-400" />
                Por Turma
              </div>
              {summary.turmasOrdenadas.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {summary.turmasOrdenadas.map(([turma, qtd]) => (
                    <span
                      key={turma}
                      className="px-2 py-0.5 rounded text-xs font-mono bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                    >
                      {turma}: <strong>{qtd}</strong>
                    </span>
                  ))}
                </div>
              ) : (
                <span className="text-xs text-slate-400">Nenhuma aula</span>
              )}
            </div>

            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                <CalendarDays className="w-3.5 h-3.5 text-slate-400" />
                Por Dia
              </div>
              {summary.diasOrdenados.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {summary.diasOrdenados.map((d) => (
                    <span
                      key={d.label}
                      className="px-2 py-0.5 rounded text-xs font-mono bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                    >
                      {d.label.slice(0, 3)}: <strong>{d.count}</strong>
                    </span>
                  ))}
                </div>
              ) : (
                <span className="text-xs text-slate-400">Nenhuma aula</span>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
          {onFilterInGrid && (
            <button
              type="button"
              onClick={() => {
                onFilterInGrid(professor);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded-md hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors cursor-pointer"
            >
              <Filter className="w-3.5 h-3.5" />
              Ver na Grade
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
