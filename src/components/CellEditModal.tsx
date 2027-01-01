import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  ExternalLink,
  Lock,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  DispatchConfig,
  FeriadoItem,
  MateriaEntry,
  RegistroAula,
} from '../types/schedule';
import {
  buildFeriadosSet,
  capitalize,
  getHorarioAula,
  getLabelDia,
  normalizar,
  parseCellToRegistro,
} from '../utils/scheduleParser';
import { getAccessToken } from '../services/googleAuth';
import { createRecurringCalendarEvent } from '../services/googleWorkspace';
import { detectScheduleConflicts } from './ConflictAuditPanel';

interface CellEditModalProps {
  cell: {
    dia: string;
    horario: string;
    turma: string;
    registro?: RegistroAula;
  } | null;
  allRegistros?: RegistroAula[];
  canEdit: boolean;
  hasToken: boolean;
  isSigningIn: boolean;
  dispatchConfig: DispatchConfig;
  feriados: FeriadoItem[];
  coresProf: Record<string, string>;
  materias?: MateriaEntry[];
  professoresCadastro?: string[];
  onRequestUnlock: () => void;
  onRequestSignIn: () => void;
  onSave: (dia: string, horario: string, turma: string, rawText: string) => void;
  onClose: () => void;
}

function formatIsoToBR(iso: string): string {
  const [y, m, d] = String(iso || '').split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

export const CellEditModal: React.FC<CellEditModalProps> = ({
  cell,
  allRegistros = [],
  canEdit,
  hasToken,
  isSigningIn,
  dispatchConfig,
  feriados,
  coresProf,
  materias = [],
  professoresCadastro = [],
  onRequestUnlock,
  onRequestSignIn,
  onSave,
  onClose,
}) => {
  const [rawText, setRawText] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [syncDone, setSyncDone] = useState<{ htmlLink?: string } | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  useEffect(() => {
    if (cell) {
      const reg = cell.registro;
      const initial = reg
        ? reg.textoOriginal ||
          (reg.salaRef ? `${reg.professor} (${reg.salaRef})` : reg.professor)
        : '';
      setRawText(initial);
      setSyncing(false);
      setSyncDone(null);
      setSyncError(null);
    }
  }, [cell]);

  // Simulate saving the draft text and check for teacher/room clashes in real time
  const liveConflicts = useMemo(() => {
    if (!cell || allRegistros.length === 0) return [];
    const targetDiaNorm = normalizar(cell.dia);
    const targetHor = cell.horario.trim();
    const targetTurma = cell.turma.trim();

    const sameSlotOthers = allRegistros.filter(
      (r) =>
        normalizar(r.dia) === targetDiaNorm &&
        r.horario.trim() === targetHor &&
        r.turma.trim() !== targetTurma
    );

    const candidate = canEdit
      ? rawText.trim()
        ? parseCellToRegistro(cell.dia, cell.horario, cell.turma, rawText.trim())
        : null
      : cell.registro || null;

    if (!candidate) return [];

    return detectScheduleConflicts([...sameSlotOthers, candidate]).filter((c) =>
      c.ocorrencias.some((o) => o.turma.trim() === targetTurma)
    );
  }, [cell, allRegistros, canEdit, rawText]);

  if (!cell) return null;

  const time = getHorarioAula(cell.horario);
  const diaLabel = getLabelDia(cell.dia);
  const effectiveRegistro =
    (canEdit
      ? parseCellToRegistro(cell.dia, cell.horario, cell.turma, rawText)
      : cell.registro) || cell.registro;
  const canSyncCalendar = Boolean(
    effectiveRegistro && rawText.trim() && time.inicio !== '--:--'
  );

  const conflictWarningBox =
    liveConflicts.length > 0 ? (
      <div
        role="alert"
        className="rounded-md border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 p-3 space-y-1.5"
      >
        <div className="flex items-center gap-1.5 text-xs font-semibold text-red-800 dark:text-red-300">
          <AlertTriangle className="w-4 h-4 shrink-0 text-red-600 dark:text-red-400" />
          Conflito detectado neste horário
        </div>
        <ul className="space-y-1 text-[11px] text-red-700 dark:text-red-200">
          {liveConflicts.map((c) => {
            const otherTurmas = c.ocorrencias
              .filter((o) => o.turma.trim() !== cell.turma.trim())
              .map((o) => o.turma)
              .join(', ');
            return (
              <li key={c.id}>
                {c.tipo === 'professor' ? 'Professor' : 'Sala'}:{' '}
                <strong>{c.recurso}</strong> já alocado(a) em{' '}
                <strong>{otherTurmas}</strong>.
              </li>
            );
          })}
        </ul>
      </div>
    ) : null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    onSave(cell.dia, cell.horario, cell.turma, rawText.trim());
    onClose();
  };

  const handleSyncToGoogleCalendar = async () => {
    if (!effectiveRegistro) return;
    setSyncError(null);
    setSyncDone(null);

    const token = await getAccessToken();
    if (!token) {
      setSyncError(
        'Conecte sua conta Google para criar o evento recorrente na sua agenda.'
      );
      return;
    }

    setSyncing(true);
    try {
      const feriadosSet = buildFeriadosSet(feriados);
      const corHex = coresProf[effectiveRegistro.professor] || '#1a73e8';
      const created = await createRecurringCalendarEvent(token, {
        aula: effectiveRegistro,
        nomeProfessor: effectiveRegistro.professor,
        summary: `${capitalize(effectiveRegistro.professor)} — ${cell.turma} (${cell.horario})`,
        corHex,
        dataInicioISO: dispatchConfig.dataInicio,
        dataFimISO: dispatchConfig.dataFim,
        feriadosSet,
      });
      setSyncDone({ htmlLink: created.htmlLink });
    } catch (err) {
      setSyncError(
        err instanceof Error
          ? err.message
          : 'Não foi possível criar o evento no Google Agenda.'
      );
    } finally {
      setSyncing(false);
    }
  };

  const calendarSyncSection = canSyncCalendar ? (
    <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 p-3.5 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
            <CalendarPlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            Sincronizar com Google Agenda
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            Evento semanal recorrente de {formatIsoToBR(dispatchConfig.dataInicio)} até{' '}
            {formatIsoToBR(dispatchConfig.dataFim)} ({feriados.length} feriados excluídos).
          </p>
        </div>
      </div>

      {hasToken ? (
        <button
          type="button"
          onClick={() => void handleSyncToGoogleCalendar()}
          disabled={syncing}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-md transition-colors cursor-pointer"
        >
          {syncing ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <CalendarPlus className="w-3.5 h-3.5" />
          )}
          {syncing ? 'Sincronizando com Google Agenda...' : 'Adicionar aula recorrente ao Google Agenda'}
        </button>
      ) : (
        <button
          type="button"
          onClick={onRequestSignIn}
          disabled={isSigningIn}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 rounded-md transition-colors cursor-pointer"
        >
          <CalendarPlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          {isSigningIn ? 'Conectando Google...' : 'Conectar Google para sincronizar na Agenda'}
        </button>
      )}

      {syncDone && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-700 dark:text-emerald-300 font-medium pt-0.5">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            Aula sincronizada no seu Google Agenda!
          </span>
          {syncDone.htmlLink && (
            <a
              href={syncDone.htmlLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 underline hover:text-emerald-900 dark:hover:text-emerald-100"
            >
              Abrir evento
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      )}

      {syncError && (
        <div className="flex items-start gap-1.5 text-[11px] text-red-600 dark:text-red-400 font-medium">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{syncError}</span>
        </div>
      )}
    </div>
  ) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-lg">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {!canEdit
                ? 'Detalhes do Horário'
                : cell.registro
                ? 'Editar Horário'
                : 'Adicionar Aula'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {diaLabel} · {cell.horario} aula ({time.inicio}–{time.fim}) · Turma {cell.turma}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded cursor-pointer"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!canEdit ? (
          <div className="p-5 space-y-4">
            <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-md p-3.5 space-y-1.5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Conteúdo da célula
              </div>
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {rawText || 'Horário livre'}
              </div>
              {cell.registro?.salaRef && (
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  Local: {cell.registro.salaRef}
                </div>
              )}
            </div>

            {conflictWarningBox}

            {calendarSyncSection}

            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={onRequestUnlock}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded-md hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                Ativar edição com senha
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            <div>
              <label
                htmlFor="cell-raw-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Disciplina / Professor e Sala
              </label>
              <input
                id="cell-raw-input"
                type="text"
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="Ex: HIST MEL (SALA LÉLIA GONZALEZ)"
                list="cell-professor-suggestions"
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600"
                autoFocus
              />
              <datalist id="cell-professor-suggestions">
                {professoresCadastro.map((professor) => (
                  <option key={professor} value={professor} />
                ))}
                {materias.map((materia) => (
                  <option
                    key={materia.id}
                    value={`${materia.sigla} `}
                    label={`${materia.sigla} — ${materia.nome}`}
                  />
                ))}
              </datalist>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                Informe no formato <span className="font-mono">DISCIPLINA PROFESSOR (SALA)</span>.
                Atividades especiais como VIVÊNCIA, CONEXÃO, CLUBE, GC, MU, IC ou PRÉ-MÉDIO são
                classificadas automaticamente.
              </p>
            </div>

            {conflictWarningBox}

            {calendarSyncSection}

            <div className="flex items-center justify-between gap-3 pt-2">
              {cell.registro ? (
                <button
                  type="button"
                  onClick={() => {
                    onSave(cell.dia, cell.horario, cell.turma, '');
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-md hover:bg-red-100 dark:hover:bg-red-900/60 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remover aula
                </button>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors cursor-pointer"
                >
                  Salvar alteração
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

