import React, { useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertCircle,
  CalendarPlus,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  Mail,
  RefreshCw,
  RotateCcw,
  Send,
  Upload,
  X,
} from 'lucide-react';
import {
  ControleRegistro,
  DispatchConfig,
  DispatchLogEntry,
  EmailEntry,
  EscolaConfig,
  FeriadoItem,
  RegistroAula,
} from '../types/schedule';
import {
  buildDadosFromMatrix,
  buildEmailHtml,
  horarioEscolarTitulo,
  buildFeriadosSet,
  buscarEmailProf,
  capitalize,
  normalizar,
} from '../utils/scheduleParser';
import {
  createRecurringCalendarEvent,
  exportScheduleToGoogleSheets,
  ExportScheduleSheetsResult,
  extractSpreadsheetId,
  fetchSpreadsheetMetadata,
  fetchSheetValues,
  parseEmailSheetValues,
  parseFeriadosSheetValues,
  sendGmailHtmlMessage,
  SpreadsheetMetadata,
} from '../services/googleWorkspace';
import { getAccessToken, isRunningInIframe } from '../services/googleAuth';
import { GoogleSignInButton } from './GoogleSignInButton';
import { ConfirmModal } from './ConfirmModal';
import { WorkloadStatsPanel } from './WorkloadStatsPanel';
import { ConflictAuditPanel } from './ConflictAuditPanel';
import { GoogleSheetsModal, GoogleSheetsModalTab } from './GoogleSheetsModal';

interface WorkspaceDispatchViewProps {
  user: User | null;
  hasToken: boolean;
  isSigningIn: boolean;
  authError?: string | null;
  onDismissAuthError?: () => void;
  onSignIn: () => void;
  onSignInRedirect?: () => void;
  onSignOut: () => void;
  onFilterProfessorInGrid?: (prof: string) => void;
  onFilterSlotInGrid?: (dia: string, horario: string) => void;
  onEditConflictCell?: (registro: RegistroAula) => void;
  sheetsModalOpen?: boolean;
  sheetsModalInitialTab?: GoogleSheetsModalTab;
  onOpenSheetsModal?: (tab?: GoogleSheetsModalTab) => void;
  onCloseSheetsModal?: () => void;
  registros: RegistroAula[];
  professores: string[];
  coresProf: Record<string, string>;
  emailEntries: EmailEntry[];
  feriados: FeriadoItem[];
  controle: Record<string, ControleRegistro>;
  dispatchConfig: DispatchConfig;
  escolaConfig: EscolaConfig;
  canEdit: boolean;
  isDark?: boolean;
  onRequestUnlock: () => void;
  onUpdateDispatchConfig: (cfg: DispatchConfig) => void;
  onMarkSent: (profOriginal: string, email: string) => void;
  onResetControle: () => void;
  onImportFromSheet: (payload: {
    registros?: RegistroAula[];
    emails?: EmailEntry[];
    feriados?: FeriadoItem[];
  }) => void;
}

export const WorkspaceDispatchView: React.FC<WorkspaceDispatchViewProps> = ({
  user,
  hasToken,
  isSigningIn,
  authError,
  onDismissAuthError,
  onSignIn,
  onSignInRedirect,
  onSignOut,
  onFilterProfessorInGrid,
  onFilterSlotInGrid,
  onEditConflictCell,
  sheetsModalOpen: controlledSheetsOpen,
  sheetsModalInitialTab = 'export',
  onOpenSheetsModal,
  onCloseSheetsModal,
  registros,
  professores,
  coresProf,
  emailEntries,
  feriados,
  controle,
  dispatchConfig,
  escolaConfig,
  canEdit,
  isDark = false,
  onRequestUnlock,
  onUpdateDispatchConfig,
  onMarkSent,
  onResetControle,
  onImportFromSheet,
}) => {
  const [sheetInput, setSheetInput] = useState('');
  const [sheetMeta, setSheetMeta] = useState<SpreadsheetMetadata | null>(null);
  const [tabHorario, setTabHorario] = useState('Página2');
  const [tabEmail, setTabEmail] = useState('email');
  const [tabFeriados, setTabFeriados] = useState('feriados');
  const [sheetLoading, setSheetLoading] = useState(false);
  const [sheetMessage, setSheetMessage] = useState<{
    type: 'ok' | 'erro';
    text: string;
  } | null>(null);

  const [sending, setSending] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [logs, setLogs] = useState<DispatchLogEntry[]>([]);
  const [confirmDispatchOpen, setConfirmDispatchOpen] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [dispatchMode, setDispatchMode] = useState<'both' | 'calendar_only'>('both');

  // Google Sheets export state
  const [exportMode, setExportMode] = useState<'new' | 'existing'>('new');
  const [exportTitle, setExportTitle] = useState(() => horarioEscolarTitulo(escolaConfig));
  const [exportExistingInput, setExportExistingInput] = useState('');
  const [exportTabTitle, setExportTabTitle] = useState('Grade Horária');
  const [exportIncludeEspeciais, setExportIncludeEspeciais] = useState(true);
  const [exportIncludeResumo, setExportIncludeResumo] = useState(true);
  const [exportingSheet, setExportingSheet] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportResult, setExportResult] = useState<ExportScheduleSheetsResult | null>(null);
  const [confirmOverwriteSheetOpen, setConfirmOverwriteSheetOpen] = useState(false);

  const [localSheetsOpen, setLocalSheetsOpen] = useState(false);
  const [localSheetsTab, setLocalSheetsTab] = useState<GoogleSheetsModalTab>('export');
  const effectiveSheetsOpen =
    controlledSheetsOpen !== undefined ? controlledSheetsOpen : localSheetsOpen;
  const effectiveSheetsTab =
    controlledSheetsOpen !== undefined ? sheetsModalInitialTab : localSheetsTab;

  const openSheetsModal = (tab: GoogleSheetsModalTab = 'export') => {
    if (onOpenSheetsModal) {
      onOpenSheetsModal(tab);
    } else {
      setLocalSheetsTab(tab);
      setLocalSheetsOpen(true);
    }
  };

  const closeSheetsModal = () => {
    if (onCloseSheetsModal) {
      onCloseSheetsModal();
    } else {
      setLocalSheetsOpen(false);
    }
  };

  const emailMap = useMemo(() => {
    const map: Record<string, string> = {};
    emailEntries.forEach((e) => {
      const k = normalizar(e.nome);
      if (k && e.email) map[k] = e.email.trim().toLowerCase();
    });
    return map;
  }, [emailEntries]);

  const profPlan = useMemo(() => {
    const byProf: Record<string, { nomeOriginal: string; aulas: RegistroAula[] }> = {};
    registros.forEach((r) => {
      if (r.tipo === 'especial') return;
      const chave = normalizar(r.professor);
      if (!byProf[chave]) byProf[chave] = { nomeOriginal: r.professor, aulas: [] };
      byProf[chave].aulas.push(r);
    });

    const chaves = Object.keys(byProf).sort();
    const prontos: { chave: string; nomeOriginal: string; email: string; aulas: RegistroAula[]; cor: string }[] = [];
    const pulados: string[] = [];
    const semEmail: string[] = [];

    chaves.forEach((chave) => {
      const dados = byProf[chave];
      const cor = coresProf[dados.nomeOriginal] || '#1a73e8';
      if (dispatchMode === 'both' && dispatchConfig.pularJaEnviados && controle[chave]) {
        pulados.push(dados.nomeOriginal);
        return;
      }
      const email = buscarEmailProf(chave, emailMap);
      if (!email) {
        semEmail.push(dados.nomeOriginal);
        return;
      }
      prontos.push({
        chave,
        nomeOriginal: dados.nomeOriginal,
        email,
        aulas: dados.aulas,
        cor,
      });
    });

    return {
      totalProfs: chaves.length,
      prontos,
      pulados,
      semEmail,
      totalEventos: prontos.reduce((acc, p) => acc + p.aulas.length, 0),
    };
  }, [registros, coresProf, dispatchConfig.pularJaEnviados, controle, emailMap, dispatchMode]);

  const handleLoadSpreadsheet = async () => {
    setSheetMessage(null);
    const token = await getAccessToken();
    if (!token) {
      setSheetMessage({
        type: 'erro',
        text: 'Conecte sua conta Google primeiro para acessar planilhas.',
      });
      return;
    }
    const id = extractSpreadsheetId(sheetInput);
    if (!id) {
      setSheetMessage({
        type: 'erro',
        text: 'Informe a URL ou o ID da planilha Google.',
      });
      return;
    }
    setSheetLoading(true);
    try {
      const meta = await fetchSpreadsheetMetadata(id, token);
      setSheetMeta(meta);
      if (meta.sheets.includes('Página2')) setTabHorario('Página2');
      else if (meta.sheets.length > 0) setTabHorario(meta.sheets[0]);

      if (meta.sheets.includes('email')) setTabEmail('email');
      else setTabEmail('');

      if (meta.sheets.includes('feriados')) setTabFeriados('feriados');
      else setTabFeriados('');

      setSheetMessage({
        type: 'ok',
        text: `Planilha "${meta.title}" carregada (${meta.sheets.length} abas). Selecione as abas e clique em Importar Dados.`,
      });
    } catch (err) {
      setSheetMessage({
        type: 'erro',
        text: err instanceof Error ? err.message : 'Erro ao carregar planilha.',
      });
    } finally {
      setSheetLoading(false);
    }
  };

  const handleImportTabs = async () => {
    setSheetMessage(null);
    const token = await getAccessToken();
    if (!token || !sheetMeta) return;
    const id = extractSpreadsheetId(sheetInput);
    setSheetLoading(true);
    try {
      let importedRegistros: RegistroAula[] | undefined;
      let novasTurmas: string[] = [];
      let importedEmails: EmailEntry[] | undefined;
      let importedFeriados: FeriadoItem[] | undefined;

      if (tabHorario) {
        const vals = await fetchSheetValues(id, tabHorario, token);
        const parsed = buildDadosFromMatrix(vals);
        if (parsed.erro) throw new Error(parsed.erro);
        importedRegistros = parsed.registros;
        novasTurmas = parsed.turmas.filter(
          (t) =>
            !escolaConfig.turmas.some(
              (ct) => normalizar(ct.nome) === normalizar(t)
            ) &&
            importedRegistros?.some((r) => normalizar(r.turma) === normalizar(t))
        );
      }
      if (tabEmail) {
        const vals = await fetchSheetValues(id, tabEmail, token);
        importedEmails = parseEmailSheetValues(vals);
      }
      if (tabFeriados) {
        const vals = await fetchSheetValues(id, tabFeriados, token);
        importedFeriados = parseFeriadosSheetValues(vals);
      }

      onImportFromSheet({
        registros: importedRegistros,
        emails: importedEmails,
        feriados: importedFeriados,
      });

      setSheetMessage({
        type: 'ok',
        text: `Importação concluída: ${importedRegistros?.length ?? 0} aulas, ${importedEmails?.length ?? 0} emails, ${importedFeriados?.length ?? 0} feriados.${novasTurmas.length ? ` Novas turmas criadas na configuração: ${novasTurmas.join(', ')}.` : ''}`,
      });
    } catch (err) {
      setSheetMessage({
        type: 'erro',
        text: err instanceof Error ? err.message : 'Erro ao importar abas.',
      });
    } finally {
      setSheetLoading(false);
    }
  };

  const executeSheetsExport = async () => {
    setConfirmOverwriteSheetOpen(false);
    setExportError(null);
    setExportResult(null);

    const token = await getAccessToken();
    if (!token) {
      setExportError(
        'Conecte sua conta Google no topo desta seção para exportar a planilha.'
      );
      return;
    }

    setExportingSheet(true);
    try {
      const result = await exportScheduleToGoogleSheets({
        accessToken: token,
        mode: exportMode,
        spreadsheetTitle: exportTitle,
        spreadsheetIdOrUrl: exportExistingInput,
        targetSheetTitle: exportTabTitle,
        registros,
        coresProf,
        emailEntries,
        includeEspeciais: exportIncludeEspeciais,
        includeResumoSheet: exportIncludeResumo,
      });
      setExportResult(result);
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : 'Erro ao exportar grade para o Google Sheets.'
      );
    } finally {
      setExportingSheet(false);
    }
  };

  const handleTriggerSheetsExport = () => {
    setExportError(null);
    if (!hasToken) {
      setExportError(
        'Conecte sua conta Google no topo desta seção para exportar a planilha.'
      );
      return;
    }
    if (exportMode === 'existing') {
      const targetId = extractSpreadsheetId(exportExistingInput);
      if (!targetId) {
        setExportError('Informe a URL ou o ID da planilha existente.');
        return;
      }
      setConfirmOverwriteSheetOpen(true);
      return;
    }
    void executeSheetsExport();
  };

  const executeDispatch = async () => {
    setConfirmDispatchOpen(false);
    const token = await getAccessToken();
    if (!token) {
      setLogs([
        {
          professor: 'SISTEMA',
          email: null,
          status: 'erro',
          eventosCriados: 0,
          mensagem: 'Conecte sua conta Google antes de iniciar o envio.',
        },
      ]);
      return;
    }

    setSending(true);
    const nextLogs: DispatchLogEntry[] = [];
    const feriadosSet = buildFeriadosSet(feriados);

    profPlan.pulados.forEach((nome) => {
      nextLogs.push({
        professor: nome,
        email: null,
        status: 'pulado',
        eventosCriados: 0,
        mensagem: 'Já enviado anteriormente (controle)',
      });
    });

    profPlan.semEmail.forEach((nome) => {
      nextLogs.push({
        professor: nome,
        email: null,
        status: 'sem_email',
        eventosCriados: 0,
        mensagem: 'Email não cadastrado na aba de professores',
      });
    });

    for (let i = 0; i < profPlan.prontos.length; i++) {
      const p = profPlan.prontos[i];
      setProgressText(
        `Processando ${i + 1} de ${profPlan.prontos.length}: ${capitalize(p.nomeOriginal)}...`
      );

      let eventosOk = 0;
      const errosEvento: string[] = [];

      for (const aula of p.aulas) {
        try {
          await createRecurringCalendarEvent(token, {
            aula,
            nomeProfessor: p.nomeOriginal,
            emailConvidado: p.email,
            corHex: p.cor,
            dataInicioISO: dispatchConfig.dataInicio,
            dataFimISO: dispatchConfig.dataFim,
            feriadosSet,
          });
          eventosOk++;
        } catch (err) {
          errosEvento.push(
            `${aula.turma}/${aula.horario}: ${
              err instanceof Error ? err.message : 'erro'
            }`
          );
        }
      }

      if (dispatchMode === 'both') {
        try {
          const { htmlBody } = buildEmailHtml(
            p.nomeOriginal,
            p.aulas,
            p.cor,
            dispatchConfig.dataInicio,
            dispatchConfig.dataFim
          );
          await sendGmailHtmlMessage(
            token,
            p.email,
            `Seu ${horarioEscolarTitulo(escolaConfig)}`,
            htmlBody
          );
          onMarkSent(p.nomeOriginal, p.email);
          nextLogs.push({
            professor: p.nomeOriginal,
            email: p.email,
            status: 'enviado',
            eventosCriados: eventosOk,
            mensagem:
              errosEvento.length > 0
                ? `Email enviado; ${errosEvento.length} erro(s) na agenda`
                : `Email enviado e ${eventosOk} evento(s) criados`,
          });
        } catch (err) {
          nextLogs.push({
            professor: p.nomeOriginal,
            email: p.email,
            status: 'erro',
            eventosCriados: eventosOk,
            mensagem:
              err instanceof Error ? err.message : 'Erro ao enviar email via Gmail',
          });
        }
      } else {
        nextLogs.push({
          professor: p.nomeOriginal,
          email: p.email,
          status: errosEvento.length === p.aulas.length ? 'erro' : 'enviado',
          eventosCriados: eventosOk,
          mensagem:
            errosEvento.length > 0
              ? `${eventosOk} evento(s) criados; erros: ${errosEvento[0]}`
              : `${eventosOk} evento(s) recorrentes criados na agenda`,
        });
      }

      setLogs([...nextLogs]);
    }

    setProgressText('');
    setSending(false);
  };

  const controleList = Object.values(controle);

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Integração Google Workspace
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Conecte sua conta Google para enviar emails pelo Gmail, criar eventos recorrentes no Google Agenda e importar ou exportar grades formatadas no Google Planilhas.
            </p>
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
          <div className="px-3.5 py-2.5 bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 rounded-md text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-start gap-2 flex-1 min-w-0 sm:min-w-[220px]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
              <span>{authError}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onSignIn}
                disabled={isSigningIn}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                Tentar novamente
              </button>
              {isRunningInIframe() ? (
                <a
                  href={typeof window !== 'undefined' ? window.location.href : '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-amber-900 dark:text-amber-100 bg-white dark:bg-amber-900/50 border border-amber-300 dark:border-amber-700 rounded hover:bg-amber-100 dark:hover:bg-amber-900/80 transition-colors whitespace-nowrap"
                >
                  <ExternalLink className="w-3 h-3" />
                  Abrir em nova aba
                </a>
              ) : (
                onSignInRedirect && (
                  <button
                    type="button"
                    onClick={onSignInRedirect}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-amber-900 dark:text-amber-100 bg-white dark:bg-amber-900/50 border border-amber-300 dark:border-amber-700 rounded hover:bg-amber-100 dark:hover:bg-amber-900/80 transition-colors whitespace-nowrap cursor-pointer"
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
                  className="text-amber-700 dark:text-amber-300 hover:text-amber-950 dark:hover:text-white cursor-pointer p-0.5"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Importar de Planilha Google (opcional)
            </h3>
          </div>
          <button
            type="button"
            onClick={() => openSheetsModal('import')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
          >
            Sincronizar no Modal
            <kbd className="px-1 py-0.5 text-[10px] font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded">
              Ctrl+S
            </kbd>
          </button>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          O aplicativo já vem carregado com a grade completa da EMPMC 2026 e os feriados de 2026–2027; na aba Escola você configura outra escola/ano. Caso queira sincronizar com uma planilha do Google Drive, cole o link ou ID abaixo. Turmas novas da planilha são criadas automaticamente na configuração.
        </p>

        <div className="flex flex-wrap gap-3">
          <input
            type="text"
            value={sheetInput}
            onChange={(e) => setSheetInput(e.target.value)}
            disabled={!canEdit}
            placeholder="https://docs.google.com/spreadsheets/d/... ou ID da planilha"
            className="w-full sm:flex-1 sm:min-w-[260px] px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600 disabled:bg-slate-50 dark:disabled:bg-slate-950 disabled:text-slate-400"
          />
          <button
            type="button"
            onClick={handleLoadSpreadsheet}
            disabled={!canEdit || sheetLoading || !hasToken}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${sheetLoading ? 'animate-spin' : ''}`} />
            Carregar Abas
          </button>
        </div>

        {sheetMeta && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Aba de Horário
              </label>
              <select
                value={tabHorario}
                onChange={(e) => setTabHorario(e.target.value)}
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
                onChange={(e) => setTabEmail(e.target.value)}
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
                onChange={(e) => setTabFeriados(e.target.value)}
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
            <button
              type="button"
              onClick={handleImportTabs}
              disabled={sheetLoading || !canEdit}
              className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
            >
              Importar Dados
            </button>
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

      {/* Export Current Timetable to Google Sheets */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Exportar Grade Horária para Google Planilhas
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Gera uma planilha diretamente no seu Google Sheets preservando cores dos professores, destaque em negrito para disciplinas/professores, blocos mesclados por dia e horários das aulas.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openSheetsModal('export')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              Modal Rápido
              <kbd className="px-1 py-0.5 text-[10px] font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded">
                Ctrl+S
              </kbd>
            </button>
            <div
              className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5"
              role="group"
              aria-label="Destino da exportação"
            >
            <button
              type="button"
              onClick={() => {
                setExportMode('new');
                setExportError(null);
              }}
              className={`px-3 py-1.5 rounded text-xs font-medium transition-colors cursor-pointer ${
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
                setExportMode('existing');
                if (!exportExistingInput && sheetInput) {
                  setExportExistingInput(sheetInput);
                }
                setExportError(null);
              }}
              className={`px-3 py-1.5 rounded text-xs font-medium transition-colors cursor-pointer ${
                exportMode === 'existing'
                  ? 'bg-slate-900 dark:bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Planilha Existente
            </button>
          </div>
          </div>
        </div>

        {exportMode === 'new' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Nome da Nova Planilha
              </label>
              <input
                type="text"
                value={exportTitle}
                onChange={(e) => setExportTitle(e.target.value)}
                placeholder={horarioEscolarTitulo(escolaConfig)}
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
                onChange={(e) => setExportTabTitle(e.target.value)}
                placeholder="Grade Horária"
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                URL ou ID da Planilha Existente
              </label>
              <input
                type="text"
                value={exportExistingInput}
                onChange={(e) => setExportExistingInput(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/... ou ID da planilha"
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Aba de Destino (cria ou atualiza)
              </label>
              <input
                type="text"
                value={exportTabTitle}
                onChange={(e) => setExportTabTitle(e.target.value)}
                placeholder="Grade Horária"
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 dark:text-slate-300">
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={exportIncludeEspeciais}
                onChange={(e) => setExportIncludeEspeciais(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600"
              />
              Incluir atividades especiais (Vivência, Conexão, GC, MU, IC)
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={exportIncludeResumo}
                onChange={(e) => setExportIncludeResumo(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600"
              />
              Gerar aba &ldquo;Professores &amp; Carga&rdquo;
            </label>
          </div>

          <button
            type="button"
            onClick={handleTriggerSheetsExport}
            disabled={exportingSheet || !hasToken || registros.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            {exportingSheet ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Upload className="w-4 h-4" />
            )}
            {exportingSheet ? 'Exportando...' : 'Exportar para Google Sheets'}
          </button>
        </div>

        {!hasToken && (
          <p className="text-xs text-amber-700 dark:text-amber-400 font-medium">
            Conecte sua conta Google no topo desta seção para habilitar a exportação direta para o Google Sheets.
          </p>
        )}

        {exportError && (
          <div className="text-xs font-medium flex items-start gap-1.5 text-red-600 dark:text-red-400">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{exportError}</span>
          </div>
        )}

        {exportResult && (
          <div className="p-3.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2 text-xs text-emerald-900 dark:text-emerald-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">
                  Planilha &ldquo;{exportResult.title}&rdquo; exportada com sucesso!
                </div>
                <div className="text-emerald-700 dark:text-emerald-300 mt-0.5">
                  Aba <strong>{exportResult.sheetTitle}</strong> · {exportResult.totalAulas} registro(s) formatados com cores dos professores e salas.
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

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Envio de Emails (Gmail) e Eventos Recorrentes (Google Agenda)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Cria eventos semanais (<span className="font-mono">RRULE:FREQ=WEEKLY</span>) com exclusão automática de feriados (<span className="font-mono">EXDATE</span>) e envia a tabela HTML individual para cada professor.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              Início do Semestre Letivo
            </label>
            <input
              type="date"
              disabled={!canEdit}
              value={dispatchConfig.dataInicio}
              onChange={(e) =>
                onUpdateDispatchConfig({
                  ...dispatchConfig,
                  dataInicio: e.target.value,
                })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md font-mono tabular-nums disabled:bg-slate-50 dark:disabled:bg-slate-950 disabled:text-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              Fim do Semestre Letivo
            </label>
            <input
              type="date"
              disabled={!canEdit}
              value={dispatchConfig.dataFim}
              onChange={(e) =>
                onUpdateDispatchConfig({
                  ...dispatchConfig,
                  dataFim: e.target.value,
                })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md font-mono tabular-nums disabled:bg-slate-50 dark:disabled:bg-slate-950 disabled:text-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              Limite Semanal (aulas/prof)
            </label>
            <input
              type="number"
              min={5}
              max={40}
              disabled={!canEdit}
              value={dispatchConfig.limiteAulasSemanais ?? 15}
              onChange={(e) => {
                const v = parseInt(e.target.value, 10);
                if (!isNaN(v)) {
                  onUpdateDispatchConfig({
                    ...dispatchConfig,
                    limiteAulasSemanais: Math.max(5, Math.min(40, v)),
                  });
                }
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md font-mono tabular-nums disabled:bg-slate-50 dark:disabled:bg-slate-950 disabled:text-slate-500"
            />
          </div>
          <div className="flex items-end pb-2">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={dispatchConfig.pularJaEnviados}
                onChange={(e) =>
                  onUpdateDispatchConfig({
                    ...dispatchConfig,
                    pularJaEnviados: e.target.checked,
                  })
                }
                className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600"
              />
              Pular já enviados
            </label>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Professores regulares
            </div>
            <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {professores.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Prontos para envio
            </div>
            <div className="text-xl font-semibold font-mono tabular-nums text-blue-700 dark:text-blue-400 mt-0.5">
              {profPlan.prontos.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Já enviados (pulados)
            </div>
            <div className="text-xl font-semibold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
              {profPlan.pulados.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Sem email cadastrado
            </div>
            <div className="text-xl font-semibold font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-0.5">
              {profPlan.semEmail.length}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex flex-wrap items-center gap-3">
            {!canEdit ? (
              <button
                type="button"
                onClick={onRequestUnlock}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded-md hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors cursor-pointer"
              >
                Desbloquear edição com senha para importar ou enviar
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={sending || !hasToken || profPlan.prontos.length === 0}
                  onClick={() => {
                    setDispatchMode('both');
                    setConfirmDispatchOpen(true);
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  Enviar Emails + Agenda
                </button>
                <button
                  type="button"
                  disabled={sending || !hasToken || profPlan.prontos.length === 0}
                  onClick={() => {
                    setDispatchMode('calendar_only');
                    setConfirmDispatchOpen(true);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <CalendarPlus className="w-4 h-4" />
                  Criar Apenas Eventos na Agenda
                </button>
              </>
            )}
          </div>

          {canEdit && (
            <button
              type="button"
              onClick={() => setConfirmResetOpen(true)}
              disabled={controleList.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:border-red-300 dark:hover:border-red-700 hover:text-red-700 dark:hover:text-red-400 disabled:opacity-40 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Resetar Controle ({controleList.length})
            </button>
          )}
        </div>

        {canEdit && !hasToken && (
          <p className="text-xs text-amber-700 dark:text-amber-400 font-medium">
            Conecte sua conta Google no topo desta seção para habilitar o envio pelo Gmail e a criação de eventos no Google Agenda.
          </p>
        )}

        {sending && progressText && (
          <div className="text-sm text-blue-700 dark:text-blue-400 font-medium flex items-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin" />
            <span>{progressText}</span>
          </div>
        )}
      </div>

      <WorkloadStatsPanel
        registros={registros}
        coresProf={coresProf}
        isDark={isDark}
        limiteSobrecarga={dispatchConfig.limiteAulasSemanais ?? 15}
        canEditLimite={canEdit}
        onChangeLimiteSobrecarga={(val) =>
          onUpdateDispatchConfig({
            ...dispatchConfig,
            limiteAulasSemanais: val,
          })
        }
        onFilterProfessorInGrid={onFilterProfessorInGrid}
      />

      <ConflictAuditPanel
        registros={registros}
        onFilterSlotInGrid={onFilterSlotInGrid}
        onEditConflictCell={onEditConflictCell}
      />

      {logs.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Resultado do Processamento
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="px-4 py-2.5">Professor</th>
                  <th className="px-4 py-2.5">Email</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Eventos</th>
                  <th className="px-4 py-2.5">Detalhes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {logs.map((l, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {capitalize(l.professor)}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-600 dark:text-slate-400">
                      {l.email || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-xs font-medium whitespace-nowrap">
                      {l.status === 'enviado' && (
                        <span className="text-emerald-700 dark:text-emerald-400">
                          Enviado
                        </span>
                      )}
                      {l.status === 'pulado' && (
                        <span className="text-slate-500 dark:text-slate-400">Pulado</span>
                      )}
                      {l.status === 'sem_email' && (
                        <span className="text-amber-700 dark:text-amber-400">
                          Sem email
                        </span>
                      )}
                      {l.status === 'erro' && (
                        <span className="text-red-700 dark:text-red-400">Erro</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {l.eventosCriados}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400">
                      {l.mensagem}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {controleList.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-4 sm:px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Mail className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
              Histórico de Controle de Envios
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
              {controleList.length} registros
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="px-4 py-2.5">Professor</th>
                  <th className="px-4 py-2.5">Email</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Data do Envio</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {controleList.map((c) => (
                  <tr key={c.chaveNormalizada}>
                    <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {capitalize(c.nomeOriginal)}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-600 dark:text-slate-400">
                      {c.email}
                    </td>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {c.dataEnvio}
                    </td>
                    <td className="px-4 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      {c.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmModal
        open={confirmDispatchOpen}
        title={
          dispatchMode === 'both'
            ? 'Confirmar envio de emails e criação de eventos?'
            : 'Confirmar criação de eventos no Google Agenda?'
        }
        description={
          dispatchMode === 'both'
            ? 'Esta ação enviará emails reais pelo seu Gmail e criará eventos recorrentes no Google Agenda com convite para cada professor listado.'
            : 'Esta ação criará eventos recorrentes no seu Google Agenda com convite para os professores listados (sem enviar email resumido).'
        }
        details={[
          `Professores que receberão: ${profPlan.prontos.length}`,
          `Eventos recorrentes na agenda: ${profPlan.totalEventos} aulas semanais`,
          `Período: ${dispatchConfig.dataInicio} até ${dispatchConfig.dataFim} (${feriados.length} feriados descontados)`,
          `Pulados (já enviados): ${profPlan.pulados.length} · Sem email: ${profPlan.semEmail.length}`,
        ]}
        confirmLabel={
          dispatchMode === 'both'
            ? 'Confirmar e Enviar Tudo'
            : 'Confirmar e Criar Eventos'
        }
        onConfirm={executeDispatch}
        onCancel={() => setConfirmDispatchOpen(false)}
      />

      <ConfirmModal
        open={confirmResetOpen}
        title="Resetar controle de envios?"
        description="Isso limpará o registro de professores já notificados, permitindo reenviar emails para todos os professores novamente."
        confirmLabel="Resetar Controle"
        variant="danger"
        onConfirm={() => {
          onResetControle();
          setConfirmResetOpen(false);
        }}
        onCancel={() => setConfirmResetOpen(false)}
      />

      <ConfirmModal
        open={confirmOverwriteSheetOpen}
        title="Atualizar planilha existente no Google Sheets?"
        description="Esta ação gravará a grade horária formatada na planilha informada, substituindo todo o conteúdo e formatação da aba selecionada (e da aba 'Professores & Carga', se marcada)."
        details={[
          `Planilha (ID): ${extractSpreadsheetId(exportExistingInput)}`,
          `Aba principal: ${exportTabTitle.trim() || 'Grade Horária'}`,
          `Aba auxiliar: ${exportIncludeResumo ? 'Professores & Carga (atualizar/criar)' : 'Não gerar'}`,
        ]}
        confirmLabel="Confirmar e Exportar"
        onConfirm={() => void executeSheetsExport()}
        onCancel={() => setConfirmOverwriteSheetOpen(false)}
      />

      <GoogleSheetsModal
        isOpen={effectiveSheetsOpen}
        initialTab={effectiveSheetsTab}
        onClose={closeSheetsModal}
        user={user}
        hasToken={hasToken}
        isSigningIn={isSigningIn}
        authError={authError}
        onDismissAuthError={onDismissAuthError}
        onSignIn={onSignIn}
        onSignInRedirect={onSignInRedirect}
        onSignOut={onSignOut}
        canEdit={canEdit}
        onRequestUnlock={onRequestUnlock}
        registrosCount={registros.length}
        exportMode={exportMode}
        onChangeExportMode={(mode) => {
          setExportMode(mode);
          setExportError(null);
        }}
        exportTitle={exportTitle}
        onChangeExportTitle={setExportTitle}
        exportExistingInput={exportExistingInput}
        onChangeExportExistingInput={setExportExistingInput}
        exportTabTitle={exportTabTitle}
        onChangeExportTabTitle={setExportTabTitle}
        exportIncludeEspeciais={exportIncludeEspeciais}
        onChangeExportIncludeEspeciais={setExportIncludeEspeciais}
        exportIncludeResumo={exportIncludeResumo}
        onChangeExportIncludeResumo={setExportIncludeResumo}
        exportingSheet={exportingSheet}
        exportError={exportError}
        exportResult={exportResult}
        onTriggerExport={handleTriggerSheetsExport}
        sheetInput={sheetInput}
        onChangeSheetInput={setSheetInput}
        sheetMeta={sheetMeta}
        tabHorario={tabHorario}
        onChangeTabHorario={setTabHorario}
        tabEmail={tabEmail}
        onChangeTabEmail={setTabEmail}
        tabFeriados={tabFeriados}
        onChangeTabFeriados={setTabFeriados}
        sheetLoading={sheetLoading}
        sheetMessage={sheetMessage}
        onLoadSpreadsheet={handleLoadSpreadsheet}
        onImportTabs={handleImportTabs}
      />
    </div>
  );
};
