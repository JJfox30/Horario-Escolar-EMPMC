import React, { useEffect, useState } from 'react';
import { FileDown, X } from 'lucide-react';
import { ModoPdfGrade } from '../utils/pdfGrade';

export type OpcaoExportarPdf =
  | { tipo: 'filtrada' }
  | { tipo: ModoPdfGrade; selecao: string | null };

interface ExportarPdfModalProps {
  open: boolean;
  turmas: string[];
  professores: string[];
  /** Registros visíveis com os filtros atuais (opção "grade filtrada"). */
  registrosFiltrados: number;
  onClose: () => void;
  onExportar: (opcao: OpcaoExportarPdf) => void;
}

/**
 * Escolha do PDF da grade: a grade filtrada da tela (exportação que já
 * existia), uma página por turma (todas ou uma) ou uma página por
 * professor (todos ou um). O arquivo sai sempre claro, A4 paisagem,
 * pronto para imprimir — independente do tema da tela.
 */
export const ExportarPdfModal: React.FC<ExportarPdfModalProps> = ({
  open,
  turmas,
  professores,
  registrosFiltrados,
  onClose,
  onExportar,
}) => {
  const [modo, setModo] = useState<'filtrada' | ModoPdfGrade>('turma');
  const [turmaSel, setTurmaSel] = useState<string>('');
  const [professorSel, setProfessorSel] = useState<string>('');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const paginasEstimadas =
    modo === 'filtrada'
      ? 1
      : modo === 'turma'
        ? turmaSel
          ? 1
          : turmas.length
        : professorSel
          ? 1
          : professores.length;

  const podeExportar =
    modo === 'filtrada'
      ? registrosFiltrados > 0
      : modo === 'turma'
        ? turmas.length > 0
        : professores.length > 0;

  const exportar = () => {
    if (!podeExportar) return;
    if (modo === 'filtrada') onExportar({ tipo: 'filtrada' });
    else if (modo === 'turma')
      onExportar({ tipo: 'turma', selecao: turmaSel || null });
    else onExportar({ tipo: 'professor', selecao: professorSel || null });
  };

  const opcaoClasse = (ativo: boolean) =>
    `flex items-start gap-2.5 rounded-md border px-3 py-2.5 cursor-pointer transition-colors ${
      ativo
        ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/50'
        : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
    }`;

  const selectClasse =
    'mt-2 w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2.5 py-2 text-sm text-slate-800 dark:text-slate-100 disabled:opacity-50 cursor-pointer';

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-900/50 dark:bg-black/70 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="exportar-pdf-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-xl sm:rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h3
              id="exportar-pdf-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              Exportar PDF da grade
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              A4 paisagem, fundo claro para impressão, com escola, ano
              letivo e data de geração no cabeçalho.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded cursor-pointer shrink-0"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-3">
          <label className={opcaoClasse(modo === 'turma')}>
            <input
              type="radio"
              name="modo-pdf"
              checked={modo === 'turma'}
              onChange={() => setModo('turma')}
              className="mt-0.5 w-4 h-4 text-blue-600 cursor-pointer"
            />
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100">
                Por turma
              </span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                Uma página por turma: dias × horários, com matéria,
                professor e sala.
              </span>
              <select
                value={turmaSel}
                disabled={modo !== 'turma'}
                onChange={(e) => setTurmaSel(e.target.value)}
                className={selectClasse}
                aria-label="Turma para o PDF"
              >
                <option value="">Todas as turmas ({turmas.length})</option>
                {turmas.map((turma) => (
                  <option key={turma} value={turma}>
                    Turma {turma}
                  </option>
                ))}
              </select>
            </span>
          </label>

          <label className={opcaoClasse(modo === 'professor')}>
            <input
              type="radio"
              name="modo-pdf"
              checked={modo === 'professor'}
              onChange={() => setModo('professor')}
              className="mt-0.5 w-4 h-4 text-blue-600 cursor-pointer"
            />
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100">
                Por professor
              </span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                Uma página por professor: dias × horários, com turma,
                matéria e sala (janelas destacadas).
              </span>
              <select
                value={professorSel}
                disabled={modo !== 'professor'}
                onChange={(e) => setProfessorSel(e.target.value)}
                className={selectClasse}
                aria-label="Professor para o PDF"
              >
                <option value="">
                  Todos os professores ({professores.length})
                </option>
                {professores.map((professor) => (
                  <option key={professor} value={professor}>
                    {professor}
                  </option>
                ))}
              </select>
            </span>
          </label>

          <label className={opcaoClasse(modo === 'filtrada')}>
            <input
              type="radio"
              name="modo-pdf"
              checked={modo === 'filtrada'}
              onChange={() => setModo('filtrada')}
              className="mt-0.5 w-4 h-4 text-blue-600 cursor-pointer"
            />
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100">
                Grade filtrada da tela
              </span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                A tabela única com os filtros atuais ({registrosFiltrados}{' '}
                registro(s) visível(is)).
              </span>
            </span>
          </label>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            {paginasEstimadas === 1
              ? 'Será gerada 1 página.'
              : `Serão geradas ${paginasEstimadas} páginas (uma por ${
                  modo === 'turma' ? 'turma' : 'professor'
                }).`}
          </p>
        </div>

        <div className="flex items-center justify-end gap-3 px-5 py-4 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={exportar}
            disabled={!podeExportar}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileDown className="w-4 h-4" />
            Exportar PDF
          </button>
        </div>
      </div>
    </div>
  );
};
