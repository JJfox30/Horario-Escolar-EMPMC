import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Lock,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import { ExportScheduleSheetsResult, SpreadsheetMetadata } from '../services/googleWorkspace';
import { isRunningInIframe } from '../services/googleAuth';
import { GoogleSignInButton } from './GoogleSignInButton';

export type GoogleSheetsModalTab = 'export' | 'import';

interface GoogleSheetsModalProps {
  isOpen: boolean;
  initialTab?: GoogleSheetsModalTab;
  onClose: () => void;

  // Auth
  user: User | null;
  hasToken: boolean;
  isSigningIn: boolean;
  authError?: string | null;
  onDismissAuthError?: () => void;
  onSignIn: () => void;
  onSignInRedirect?: () => void;
  onSignOut: () => void;

  // Edit lock (needed for importing into local state)
  canEdit: boolean;
  onRequestUnlock: () => void;

  // Export state & handlers
  registrosCount: number;
  exportMode: 'new' | 'existing';
  onChangeExportMode: (mode: 'new' | 'existing') => void;
  exportTitle: string;
  onChangeExportTitle: (v: string) => void;
  exportExistingInput: string;
  onChangeExportExistingInput: (v: string) => void;
  exportTabTitle: string;
  onChangeExportTabTitle: (v: string) => void;
  exportIncludeEspeciais: boolean;
  onChangeExportIncludeEspeciais: (v: boolean) => void;
  exportIncludeResumo: boolean;
  onChangeExportIncludeResumo: (v: boolean) => void;
  exportingSheet: boolean;
  exportError: string | null;
  exportResult: ExportScheduleSheetsResult | null;
  onTriggerExport: () => void;

  // Import / sync state & handlers
  sheetInput: string;
  onChangeSheetInput: (v: string) => void;
  sheetMeta: SpreadsheetMetadata | null;
  tabHorario: string;
  onChangeTabHorario: (v: string) => void;
  tabEmail: string;
  onChangeTabEmail: (v: string) => void;
  tabFeriados: string;
  onChangeTabFeriados: (v: string) => void;
  sheetLoading: boolean;
  sheetMessage: { type: 'ok' | 'erro'; text: string } | null;
  onLoadSpreadsheet: () => void;
  onImportTabs: () => void;
}

export const GoogleSheetsModal: React.FC<GoogleSheetsModalProps> = ({
  isOpen,
  initialTab = 'export',
  onClose,
  user,
  hasToken,
  isSigningIn,
  authError,
  onDismissAuthError,
  onSignIn,
  onSignInRedirect,
  onSignOut,
  canEdit,
  onRequestUnlock,
  registrosCount,
  exportMode,
  onChangeExportMode,
  exportTitle,
  onChangeExportTitle,
  exportExistingInput,
  onChangeExportExistingInput,
  exportTabTitle,
  onChangeExportTabTitle,
  exportIncludeEspeciais,
  onChangeExportIncludeEspeciais,
  exportIncludeResumo,
  onChangeExportIncludeResumo,
  exportingSheet,
  exportError,
  exportResult,
  onTriggerExport,
  sheetInput,
  onChangeSheetInput,
  sheetMeta,
  tabHorario,
  onChangeTabHorario,
  tabEmail,
  onChangeTabEmail,
  tabFeriados,
  onChangeTabFeriados,
  sheetLoading,
  sheetMessage,
  onLoadSpreadsheet,
  onImportTabs,
}) => {
  const [activeModalTab, setActiveModalTab] = useState<GoogleSheetsModalTab>(initialTab);

  useEffect(() => {
    if (isOpen) {
      setActiveModalTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 dark:bg-slate-950/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sheets-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileSpreadsheet className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2
                  id="sheets-modal-title"
                  className="text-base font-semibold text-slate-900 dark:text-slate-100"
                >
                  Google Planilhas — Exportar &amp; Sincronizar
                </h2>
                <kbd className="px-1.5 py-0.5 text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded">
                  Ctrl+S
                </kbd>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Exporte a grade formatada ou sincronize dados de uma planilha existente.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal do Google Sheets"
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Google Auth Strip */}
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-600 dark:text-slate-300">
                {user && hasToken ? (
                  <span>
                    Conta conectada:{' '}
                    <strong className="text-slate-900 dark:text-slate-100">
                      {user.displayName || user.email}
                    </strong>
                  </span>
                ) : (
                  <span>
                    Conecte sua conta Google para ler ou gravar no Google Planilhas.
                  </span>
                )}
              </div>
              <GoogleSignInButton
                user={user}
                hasToken={hasToken}
                isSigningIn={isSigningIn}
                onSignIn={onSignIn}
                onSignOut={onSignOut}
              />
            </div>

            {authError && (
              <div className="px-3 py-2 bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 rounded-md text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-start gap-1.5 flex-1 min-w-0 sm:min-w-[200px]">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
                  <span>{authError}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onSignIn}
                    disabled={isSigningIn}
                    className="px-2 py-1 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded cursor-pointer disabled:opacity-50"
                  >
                    Tentar novamente
                  </button>
                  {isRunningInIframe() ? (
                    <a
                      href={typeof window !== 'undefined' ? window.location.href : '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-amber-900 dark:text-amber-100 bg-white dark:bg-amber-900/50 border border-amber-300 dark:border-amber-700 rounded hover:bg-amber-100 dark:hover:bg-amber-900/80"
                    >
                      <ExternalLink className="w-3 h-3" />
                      Abrir em nova aba
                    </a>
                  ) : (
                    onSignInRedirect && (
                      <button
                        type="button"
                        onClick={onSignInRedirect}
                        className="px-2 py-1 text-xs font-semibold text-amber-900 dark:text-amber-100 bg-white dark:bg-amber-900/50 border border-amber-300 dark:border-amber-700 rounded hover:bg-amber-100 dark:hover:bg-amber-900/80 cursor-pointer"
                      >
                        Entrar na mesma aba
                      </button>
                    )
                  )}
                  {onDismissAuthError && (
                    <button
                      type="button"
                      onClick={onDismissAuthError}
                      aria-label="Fechar aviso"
                      className="text-amber-700 dark:text-amber-300 hover:text-amber-950 p-0.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Mode Tabs: Export vs Sync/Import */}
          <div className="flex border-b border-slate-200 dark:border-slate-800 gap-1">
            <button
              type="button"
              onClick={() => setActiveModalTab('export')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                activeModalTab === 'export'
                  ? 'border-blue-600 text-blue-700 dark:text-blue-400'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              Exportar Grade
            </button>
            <button
              type="button"
              onClick={() => setActiveModalTab('import')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                activeModalTab === 'import'
                  ? 'border-blue-600 text-blue-700 dark:text-blue-400'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              Sincronizar / Importar
            </button>
          </div>

          {activeModalTab === 'export' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Exporta a grade atual ({registrosCount} registros) preservando cores dos professores, negrito e blocos mesclados por dia.
                </p>
                <div
                  className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5"
                  role="group"
                  aria-label="Destino da exportação"
                >
                  <button
                    type="button"
                    onClick={() => onChangeExportMode('new')}
                    className={`px-3 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                      exportMode === 'new'
                        ? 'bg-slate-900 dark:bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Nova Planilha
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onChangeExportMode('existing');
                      if (!exportExistingInput && sheetInput) {
                        onChangeExportExistingInput(sheetInput);
                      }
                    }}
                    className={`px-3 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                      exportMode === 'existing'
                        ? 'bg-slate-900 dark:bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Planilha Existente
                  </button>
                </div>
              </div>

              {exportMode === 'new' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Nome da Nova Planilha
                    </label>
                    <input
                      type="text"
                      value={exportTitle}
                      onChange={(e) => onChangeExportTitle(e.target.value)}
                      placeholder={exportTitle || "Horário Escolar"}
                      className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Nome da Aba Principal
                    </label>
                    <input
                      type="text"
                      value={exportTabTitle}
                      onChange={(e) => onChangeExportTabTitle(e.target.value)}
                      placeholder="Grade Horária"
                      className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      URL ou ID da Planilha Existente
                    </label>
                    <input
                      type="text"
                      value={exportExistingInput}
                      onChange={(e) => onChangeExportExistingInput(e.target.value)}
                      placeholder="https://docs.google.com/spreadsheets/d/... ou ID"
                      className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Aba de Destino
                    </label>
                    <input
                      type="text"
                      value={exportTabTitle}
                      onChange={(e) => onChangeExportTabTitle(e.target.value)}
                      placeholder="Grade Horária"
                      className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={exportIncludeEspeciais}
                    onChange={(e) => onChangeExportIncludeEspeciais(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600"
                  />
                  Incluir atividades especiais (Vivência, Conexão, GC, MU, IC)
                </label>
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={exportIncludeResumo}
                    onChange={(e) => onChangeExportIncludeResumo(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600"
                  />
                  Gerar aba &ldquo;Professores &amp; Carga&rdquo;
                </label>
              </div>

              {exportError && (
                <div className="text-xs font-medium flex items-start gap-1.5 text-red-600 dark:text-red-400">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{exportError}</span>
                </div>
              )}

              {exportResult && (
                <div className="p-3 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2 text-xs text-emerald-900 dark:text-emerald-200">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold">
                        Planilha &ldquo;{exportResult.title}&rdquo; exportada!
                      </div>
                      <div className="text-emerald-700 dark:text-emerald-300 mt-0.5">
                        Aba <strong>{exportResult.sheetTitle}</strong> · {exportResult.totalAulas} registro(s).
                      </div>
                    </div>
                  </div>
                  <a
                    href={exportResult.spreadsheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Abrir no Google Sheets
                  </a>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {!canEdit && (
                <div className="p-3 rounded-md bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-800 dark:text-blue-200">
                  <span className="flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    Modo visualização ativo. Desbloqueie a edição para sobrescrever os dados locais com a planilha.
                  </span>
                  <button
                    type="button"
                    onClick={onRequestUnlock}
                    className="px-2.5 py-1 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded cursor-pointer"
                  >
                    Desbloquear Edição
                  </button>
                </div>
              )}

              <div className="flex flex-wrap gap-2.5">
                <input
                  type="text"
                  value={sheetInput}
                  onChange={(e) => onChangeSheetInput(e.target.value)}
                  disabled={!canEdit}
                  placeholder="https://docs.google.com/spreadsheets/d/... ou ID da planilha"
                  className="w-full sm:flex-1 sm:min-w-[220px] px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600 disabled:bg-slate-50 dark:disabled:bg-slate-950 disabled:text-slate-400"
                />
                <button
                  type="button"
                  onClick={onLoadSpreadsheet}
                  disabled={!canEdit || sheetLoading || !hasToken}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${sheetLoading ? 'animate-spin' : ''}`} />
                  Carregar Abas
                </button>
              </div>

              {sheetMeta && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Aba de Horário
                    </label>
                    <select
                      value={tabHorario}
                      onChange={(e) => onChangeTabHorario(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    >
                      <option value="">Não importar</option>
                      {sheetMeta.sheets.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Aba de Emails
                    </label>
                    <select
                      value={tabEmail}
                      onChange={(e) => onChangeTabEmail(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    >
                      <option value="">Não importar</option>
                      {sheetMeta.sheets.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Aba de Feriados
                    </label>
                    <select
                      value={tabFeriados}
                      onChange={(e) => onChangeTabFeriados(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    >
                      <option value="">Não importar</option>
                      {sheetMeta.sheets.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {sheetMessage && (
                <div
                  className={`text-xs font-medium flex items-center gap-1.5 ${
                    sheetMessage.type === 'ok'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {sheetMessage.type === 'ok' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{sheetMessage.text}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center justify-between gap-3">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Atalho global: <span className="font-mono">Ctrl+S</span> / <span className="font-mono">⌘S</span> · <span className="font-mono">Esc</span> fecha
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
            >
              Fechar
            </button>
            {activeModalTab === 'export' ? (
              <button
                type="button"
                onClick={onTriggerExport}
                disabled={exportingSheet || !hasToken || registrosCount === 0}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                {exportingSheet ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                {exportingSheet ? 'Exportando...' : 'Exportar para Google Sheets'}
              </button>
            ) : (
              <button
                type="button"
                onClick={onImportTabs}
                disabled={!sheetMeta || sheetLoading || !canEdit}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Importar Dados
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
