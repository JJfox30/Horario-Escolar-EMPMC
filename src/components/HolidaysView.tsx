import React, { useState } from 'react';
import { CalendarOff, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { FeriadoItem } from '../types/schedule';
import { parseDataBR } from '../utils/scheduleParser';
import { ConfirmModal } from './ConfirmModal';

interface HolidaysViewProps {
  feriados: FeriadoItem[];
  canEdit: boolean;
  onRequestUnlock: () => void;
  onAddFeriado: (dataBR: string, descricao: string) => void;
  onRemoveFeriado: (id: string) => void;
  onRestoreDefaults: () => void;
}

export const HolidaysView: React.FC<HolidaysViewProps> = ({
  feriados,
  canEdit,
  onRequestUnlock,
  onAddFeriado,
  onRemoveFeriado,
  onRestoreDefaults,
}) => {
  const [dateInput, setDateInput] = useState('');
  const [descInput, setDescInput] = useState('');
  const [error, setError] = useState('');
  const [confirmRestore, setConfirmRestore] = useState(false);

  const sorted = [...feriados].sort((a, b) => {
    const da = parseDataBR(a.dataBR)?.getTime() || 0;
    const db = parseDataBR(b.dataBR)?.getTime() || 0;
    return da - db;
  });

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!dateInput || !descInput.trim()) {
      setError('Informe a data e a descrição do feriado.');
      return;
    }
    const [y, m, d] = dateInput.split('-');
    const dataBR = `${d}/${m}/${y}`;
    if (feriados.some((f) => f.dataBR === dataBR)) {
      setError('Esta data já está cadastrada na lista de feriados.');
      return;
    }
    onAddFeriado(dataBR, descInput.trim());
    setDateInput('');
    setDescInput('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Feriados e Recessos Escolares (EXDATE)
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {feriados.length} datas cadastradas · Descontadas automaticamente ao criar eventos recorrentes no Google Agenda
          </p>
        </div>
        {canEdit ? (
          <button
            type="button"
            onClick={() => setConfirmRestore(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            Restaurar Padrão (2026–2027)
          </button>
        ) : (
          <button
            type="button"
            onClick={onRequestUnlock}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded-md hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Desbloquear para editar
          </button>
        )}
      </div>

      {canEdit && (
        <form
          onSubmit={handleAdd}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5 flex flex-wrap items-end gap-3 sm:gap-4"
        >
          <div className="w-full sm:w-auto">
            <label
              htmlFor="feriado-data"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
            >
              Data do Feriado
            </label>
            <input
              id="feriado-data"
              type="date"
              value={dateInput}
              onChange={(e) => setDateInput(e.target.value)}
              className="w-full sm:w-auto px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md font-mono tabular-nums focus:outline-none focus:border-blue-600"
            />
          </div>
          <div className="w-full sm:flex-1 sm:min-w-[220px]">
            <label
              htmlFor="feriado-desc"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
            >
              Descrição
            </label>
            <input
              id="feriado-desc"
              type="text"
              value={descInput}
              onChange={(e) => setDescInput(e.target.value)}
              placeholder="Ex: Recesso Escolar / Ponto Facultativo"
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600"
            />
          </div>
          <button
            type="submit"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Adicionar Feriado
          </button>
          {error && (
            <p className="w-full text-xs text-red-600 dark:text-red-400 font-medium">
              {error}
            </p>
          )}
        </form>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        {sorted.length === 0 ? (
          <div className="py-12 text-center">
            <CalendarOff className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Nenhum feriado cadastrado.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-left text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="px-3.5 sm:px-4 py-3 whitespace-nowrap">Data</th>
                  <th className="px-3.5 sm:px-4 py-3 whitespace-nowrap">Dia da Semana</th>
                  <th className="px-3.5 sm:px-4 py-3">Descrição</th>
                  {canEdit && <th className="px-3.5 sm:px-4 py-3 text-right w-20">Remover</th>}
                </tr>
              </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {sorted.map((f) => {
                const dt = parseDataBR(f.dataBR);
                const weekday = dt
                  ? dt.toLocaleDateString('pt-BR', { weekday: 'long' })
                  : '—';
                return (
                  <tr
                    key={f.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <td className="px-4 py-2.5 font-mono tabular-nums text-slate-900 dark:text-slate-100 font-medium">
                      {f.dataBR}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400 capitalize">
                      {weekday}
                    </td>
                    <td className="px-4 py-2.5 text-slate-800 dark:text-slate-200">
                      {f.descricao}
                    </td>
                    {canEdit && (
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => onRemoveFeriado(f.id)}
                          className="inline-flex items-center justify-center p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded transition-colors cursor-pointer"
                          aria-label={`Remover ${f.descricao}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        )}
      </div>

      <ConfirmModal
        open={confirmRestore}
        title="Restaurar feriados padrão?"
        description="Isso substituirá sua lista atual pelos 27 feriados oficiais de 2026 e 2027 definidos no script original."
        confirmLabel="Restaurar Padrão"
        onConfirm={() => {
          onRestoreDefaults();
          setConfirmRestore(false);
        }}
        onCancel={() => setConfirmRestore(false)}
      />
    </div>
  );
};
