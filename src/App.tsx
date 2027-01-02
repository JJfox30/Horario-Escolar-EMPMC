import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  CalendarCheck,
  CalendarOff,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  FileDown,
  FileSpreadsheet,
  LayoutGrid,
  Lock,
  Moon,
  Printer,
  RotateCcw,
  Search,
  Sun,
  Table2,
  Unlock,
  X,
} from 'lucide-react';
import {
  CargaAlvoEntry,
  CompromissoItem,
  ControleRegistro,
  DispatchConfig,
  EmailEntry,
  MateriaEntry,
  EscolaConfig,
  EscolaSalva,
  EscolasState,
  FeriadoItem,
  IndisponibilidadeProfessor,
  RegistroAula,
} from './types/schedule';
import {
  DEFAULT_EMAILS,
  DEFAULT_FERIADOS,
  getDefaultRegistros,
} from './data/defaultSchedule';
import {
  aggregateDados,
  capitalize,
  escolaTitulo,
  getHorarioAula,
  getLabelDia,
  getTodayScheduleStatus,
  horarioEscolarTitulo,
  normalizar,
  ordemDiaIndex,
  parseCellToRegistro,
  setActiveEscolaConfig,
} from './utils/scheduleParser';
import {
  cloneEscolaConfig,
  DEFAULT_ESCOLA_CONFIG,
  ESCOLA_CONFIG_STORAGE_KEY,
  readEscolaConfig,
  sanitizeEscolaConfig,
} from './utils/escolaConfig';
import {
  addEscolas,
  cloneEscolaSalva,
  createEscolaSalva,
  duplicateEscola,
  EscolaPacote,
  getEscolaAtiva,
  loadEscolasState,
  removeEscola,
  renameEscola,
  replaceEscolaAtiva,
  saveEscolasState,
} from './utils/escolasStore';
import { mergeProfessores, renameProfessor } from './utils/professoresCadastro';
import { renomearProfessorIndisponibilidade } from './utils/indisponibilidade';
import {
  renomearMateriaCargaAlvo,
  renomearProfessorCargaAlvo,
} from './utils/cargaAlvo';
import { renameMateria } from './utils/materiasCadastro';
import { mergeCalendarioEscolar2027 } from './utils/calendarioEscolar2027';
import { aplicarImportacaoFeriados } from './utils/feriadosBrasilApi';
import { renomearProfessorCompromissos } from './utils/compromissos';
import { exportGradeToPDF, exportScheduleToPDF } from './utils/pdfExporter';
import { professoresPdfGrade } from './utils/pdfGrade';
import {
  consumeAuthReturnTab,
  getAccessToken,
  googleSignIn,
  googleSignInWithRedirect,
  initAuth,
  logout,
} from './services/googleAuth';
import { MultiSelectDropdown } from './components/MultiSelectDropdown';
import { ScheduleGrid } from './components/ScheduleGrid';
import { CellEditModal } from './components/CellEditModal';
import { ProfessorsView } from './components/ProfessorsView';
import { SimuladorFaltaPanel } from './components/SimuladorFaltaPanel';
import { GradeProfessorPanel } from './components/GradeProfessorPanel';
import {
  ExportarPdfModal,
  OpcaoExportarPdf,
} from './components/ExportarPdfModal';
import { MateriasView } from './components/MateriasView';
import { AuditoriaCadastrosPanel } from './components/AuditoriaCadastrosPanel';
import {
  AcaoAuditoria,
  auditarCadastros,
} from './utils/auditoriaCadastros';
import { GeradorView } from './components/GeradorView';
import { HolidaysView } from './components/HolidaysView';
import { ModoQuadroView } from './components/ModoQuadroView';
import { CompartilharLinkPanel } from './components/CompartilharLinkPanel';
import { LinkSomenteLeituraView } from './components/LinkSomenteLeituraView';
import {
  decodificarSnapshotLeitura,
  extrairValorLeitura,
  SnapshotLeitura,
} from './utils/linkSomenteLeitura';
import { WorkspaceDispatchView } from './components/WorkspaceDispatchView';
import { SobreView } from './components/SobreView';
import {
  ImpressaoCalendario,
  ImpressaoGrade,
} from './components/ImpressaoViews';
import { MesReferencia } from './utils/impressao';
import { ConfirmModal } from './components/ConfirmModal';
import { PasswordModal } from './components/PasswordModal';
import { ProfessorWorkloadModal } from './components/ProfessorWorkloadModal';
import { GoogleSheetsModalTab } from './components/GoogleSheetsModal';
import { EscolaApplyPayload, SchoolSettingsView } from './components/SchoolSettingsView';
import { IOSInstallModal, PWAStatusBanners } from './components/PWAInstallBanner';
import { usePWAInstall } from './hooks/usePWAInstall';
import {
  detectScheduleConflicts,
  GradeConflictAlert,
  ScheduleConflict,
} from './components/ConflictAuditPanel';
import {
  addSnapshot,
  deveCriarSnapshotPeriodico,
  loadHistorico,
  MotivoSnapshot,
  planejarRestauracao,
  proximoDesfazer,
  saveHistorico,
  SnapshotEscola,
} from './utils/backupHistorico';
import {
  analisarTroca,
  CelulaRef,
  chaveCelula,
  descreverCelula,
  descreverConflito,
  mesmaCelula,
} from './utils/trocaAulas';

type TabKey = 'grade' | 'quadro' | 'gerador' | 'professores' | 'materias' | 'auditoria' | 'feriados' | 'workspace' | 'escola' | 'sobre';

const STORAGE_KEYS = {
  registros: 'empmc_2026_registros_v1',
  emails: 'empmc_2026_emails_v1',
  materias: 'horario_escolar_materias_v1',
  indisponibilidades: 'horario_escolar_indisponibilidades_v1',
  cargaAlvo: 'horario_escolar_carga_alvo_v1',
  feriados: 'empmc_2026_feriados_v1',
  compromissos: 'horario_escolar_compromissos_v1',
  migCalendario2027: 'horario_escolar_mig_calendario_2027_v1',
  controle: 'empmc_2026_controle_v1',
  config: 'empmc_2026_dispatch_cfg_v1',
  theme: 'empmc_2026_theme_v1',
  migIliadaJordanGraziela: 'empmc_2026_mig_iliada_jordan_graziela_v1',
  migCamilaGisella: 'empmc_2026_mig_camila_gisella_v1',
  migHorarioOficial2026: 'empmc_2026_mig_horario_oficial_2026_v1',
  migQuarta2Gisella: 'empmc_2026_mig_quarta_2_6a_gisella_v1',
  migAdrianaMario: 'empmc_2026_mig_adriana_mario_v1',
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function lightenHex(hex: string, ratio = 0.5): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.substring(0, 2), 16) || 59;
  const g = parseInt(clean.substring(2, 4), 16) || 130;
  const b = parseInt(clean.substring(4, 6), 16) || 246;
  const lr = Math.round(r + (255 - r) * ratio);
  const lg = Math.round(g + (255 - g) * ratio);
  const lb = Math.round(b + (255 - b) * ratio);
  return `rgb(${lr}, ${lg}, ${lb})`;
}

/**
 * Link somente leitura (#leitura=...): abre direto na página de leitura,
 * sem carregar escolas salvas, cadastros, autenticação ou edição — só o
 * retrato que veio no link. Hash malformado mostra erro tratado, sem
 * quebrar o app. Sem hash de leitura, o sistema abre normalmente.
 */
export default function App() {
  const [valorLeitura, setValorLeitura] = useState<string | null>(() =>
    typeof window === 'undefined'
      ? null
      : extrairValorLeitura(window.location.hash)
  );
  const [snapshotLeitura, setSnapshotLeitura] =
    useState<SnapshotLeitura | null>(null);
  const [erroLeitura, setErroLeitura] = useState<string | null>(null);
  const [isDarkLeitura, setIsDarkLeitura] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.theme);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const onHashChange = () =>
      setValorLeitura(extrairValorLeitura(window.location.hash));
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (valorLeitura === null) return;
    let ativo = true;
    setSnapshotLeitura(null);
    setErroLeitura(null);
    decodificarSnapshotLeitura(valorLeitura).then((resultado) => {
      if (!ativo) return;
      if (resultado.ok) setSnapshotLeitura(resultado.snapshot);
      else setErroLeitura(resultado.erro);
    });
    return () => {
      ativo = false;
    };
  }, [valorLeitura]);

  useEffect(() => {
    if (valorLeitura === null) return;
    document.documentElement.classList.toggle('dark', isDarkLeitura);
    document.title = snapshotLeitura
      ? snapshotLeitura.tipo === 'turma'
        ? `Turma ${snapshotLeitura.alvo} — somente leitura`
        : `${snapshotLeitura.alvo} — somente leitura`
      : 'Grade somente leitura';
  }, [valorLeitura, isDarkLeitura, snapshotLeitura]);

  if (valorLeitura !== null) {
    return (
      <LinkSomenteLeituraView
        snapshot={snapshotLeitura}
        erro={erroLeitura}
        isDark={isDarkLeitura}
        onToggleTema={() => setIsDarkLeitura((prev) => !prev)}
      />
    );
  }
  return <AppPrincipal />;
}

function AppPrincipal() {
  const [activeTab, setActiveTab] = useState<TabKey>(() => {
    const returnTab = consumeAuthReturnTab();
    if (returnTab === 'workspace' || returnTab === 'professores' || returnTab === 'materias' || returnTab === 'feriados') {
      return returnTab;
    }
    try {
      const urlTab = new URLSearchParams(window.location.search).get('tab');
      if (
        urlTab === 'grade' ||
        urlTab === 'quadro' ||
        urlTab === 'gerador' ||
        urlTab === 'professores' ||
        urlTab === 'materias' ||
        urlTab === 'auditoria' ||
        urlTab === 'feriados' ||
        urlTab === 'workspace' ||
        urlTab === 'escola' ||
        urlTab === 'sobre'
      ) {
        return urlTab;
      }
    } catch {
      // ignore invalid URL
    }
    return 'grade';
  });
  const [sheetsModalOpen, setSheetsModalOpen] = useState(false);
  const [exportarPdfOpen, setExportarPdfOpen] = useState(false);
  // Folha de impressão dedicada (uma página A4 preenchida, paisagem ou
  // retrato): grade ou calendário (um mês por página). null = nenhuma folha.
  const [impressao, setImpressao] = useState<
    | { tipo: 'grade' }
    | { tipo: 'calendario'; meses: MesReferencia[]; ocultarDomingo: boolean }
    | null
  >(null);
  const imprimirFolha = (
    pedido:
      | { tipo: 'grade' }
      | { tipo: 'calendario'; meses: MesReferencia[]; ocultarDomingo: boolean }
  ) => {
    setImpressao(pedido);
    // Espera a folha montar antes de abrir a janela de impressão.
    setTimeout(() => window.print(), 120);
  };
  useEffect(() => {
    const limpar = () => setImpressao(null);
    window.addEventListener('afterprint', limpar);
    return () => window.removeEventListener('afterprint', limpar);
  }, []);
  const [sheetsModalTab, setSheetsModalTab] = useState<GoogleSheetsModalTab>('export');
  const [legendExpanded, setLegendExpanded] = useState(false);
  const pwa = usePWAInstall();

  // Dark mode state synced with <html class="dark">
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.theme);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(STORAGE_KEYS.theme, isDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [isDark]);

  // Várias escolas salvas. Na primeira abertura após esta atualização, a
  // escola única das chaves antigas vira a primeira da lista, já ativa,
  // sem perder grade, e-mails, feriados, controle ou config. de envio.
  const loadLegacyPacote = (): EscolaPacote => {
    const loadRegistros = (): RegistroAula[] => {
      const stored = readStorage<RegistroAula[] | null>(STORAGE_KEYS.registros, null);
      try {
        const syncedOficial = localStorage.getItem(STORAGE_KEYS.migHorarioOficial2026);
        if (!stored || !syncedOficial) {
          localStorage.setItem(STORAGE_KEYS.migIliadaJordanGraziela, '1');
          localStorage.setItem(STORAGE_KEYS.migCamilaGisella, '1');
          localStorage.setItem(STORAGE_KEYS.migHorarioOficial2026, '1');
          localStorage.setItem(STORAGE_KEYS.migQuarta2Gisella, '1');
          localStorage.setItem(STORAGE_KEYS.migAdrianaMario, '1');
          return getDefaultRegistros();
        }
        let current = stored;
        if (!localStorage.getItem(STORAGE_KEYS.migQuarta2Gisella)) {
          current = current.map((r) => {
            if (
              normalizar(r.dia) === 'QUARTA-FEIRA' &&
              r.horario.trim() === '2°' &&
              r.turma.trim() === '6A'
            ) {
              return (
                parseCellToRegistro(
                  r.dia,
                  r.horario,
                  r.turma,
                  'PORT GISELLA (SALA ANTONIETA DE BARROS)'
                ) || r
              );
            }
            return r;
          });
          localStorage.setItem(STORAGE_KEYS.migQuarta2Gisella, '1');
        }
        if (!localStorage.getItem(STORAGE_KEYS.migAdrianaMario)) {
          current = current.map((r) => {
            const normProf = normalizar(r.professor);
            if (normProf === 'GEO ADRIANA' || normProf === 'ADRIANA') {
              return {
                ...r,
                professor: 'GEO MÁRIO',
                textoOriginal: r.salaRef
                  ? `GEO MÁRIO (${r.salaRef})`
                  : 'GEO MÁRIO',
              };
            }
            if (normProf.includes('ADRIANA')) {
              const nextProf = r.professor.replace(/ADRIANA/gi, 'MÁRIO');
              const nextOrig = (r.textoOriginal || r.professor).replace(
                /ADRIANA/gi,
                'MÁRIO'
              );
              return {
                ...r,
                professor: nextProf,
                textoOriginal: nextOrig,
              };
            }
            return r;
          });
          localStorage.setItem(STORAGE_KEYS.migAdrianaMario, '1');
        }
        return current;
      } catch {
        if (!stored) return getDefaultRegistros();
      }
      return stored;
    };

    const emails = readStorage(STORAGE_KEYS.emails, DEFAULT_EMAILS).filter((e) => {
      const n = normalizar(e.nome);
      return (
        n !== 'MAT ILIADA' &&
        n !== 'ILIADA' &&
        n !== 'PORT CAMILA' &&
        n !== 'CAMILA' &&
        n !== 'GEO ADRIANA' &&
        n !== 'ADRIANA'
      );
    });

    const feriadosStored = readStorage(STORAGE_KEYS.feriados, DEFAULT_FERIADOS);
    const feriados = feriadosStored.map((f) =>
      (f.dataBR === '20/11/2026' || f.dataBR === '20/11/2027') &&
      f.descricao === 'Consciência Negra'
        ? { ...f, descricao: 'Dia de Zumbi dos Palmares - Consciência Negra' }
        : f
    );
    if (!feriados.some((f) => f.dataBR === '20/11/2026')) {
      feriados.push({
        id: 'f-13',
        dataBR: '20/11/2026',
        descricao: 'Dia de Zumbi dos Palmares - Consciência Negra',
      });
    }

    const dispatchSaved = readStorage<DispatchConfig>(STORAGE_KEYS.config, {
      dataInicio: '2026-03-03',
      dataFim: '2026-07-10',
      pularJaEnviados: true,
      limiteAulasSemanais: 15,
    });

    return {
      config: readEscolaConfig(),
      registros: loadRegistros(),
      emails,
      materias: readStorage<MateriaEntry[] | undefined>(
        STORAGE_KEYS.materias,
        undefined
      ),
      indisponibilidades: readStorage<
        IndisponibilidadeProfessor[] | undefined
      >(STORAGE_KEYS.indisponibilidades, undefined),
      cargaAlvo: readStorage<CargaAlvoEntry[] | undefined>(
        STORAGE_KEYS.cargaAlvo,
        undefined
      ),
      feriados,
      compromissos: readStorage<CompromissoItem[] | undefined>(
        STORAGE_KEYS.compromissos,
        undefined
      ),
      controle: readStorage(STORAGE_KEYS.controle, {}),
      dispatchConfig: {
        ...dispatchSaved,
        limiteAulasSemanais: dispatchSaved.limiteAulasSemanais ?? 15,
      },
    };
  };

  const [escolasState, setEscolasState] = useState<EscolasState>(() => {
    const loaded = loadEscolasState(localStorage, loadLegacyPacote);
    try {
      if (localStorage.getItem(STORAGE_KEYS.migCalendario2027)) return loaded;
      const migrated: EscolasState = {
        ...loaded,
        escolas: loaded.escolas.map((escola) => ({
          ...escola,
          feriados: mergeCalendarioEscolar2027(escola.feriados),
        })),
      };
      localStorage.setItem(STORAGE_KEYS.migCalendario2027, '1');
      saveEscolasState(localStorage, migrated);
      return migrated;
    } catch {
      return loaded;
    }
  });
  const escolaInicial = getEscolaAtiva(escolasState);

  // Histórico de versões (backup automático local). O ref espelha o
  // estado para vários snapshots no mesmo clique se acumularem sem
  // depender de estado ainda não propagado.
  const [historico, setHistorico] = useState<SnapshotEscola[]>(() =>
    loadHistorico(localStorage)
  );
  const historicoRef = useRef(historico);
  const [historicoAviso, setHistoricoAviso] = useState<string | null>(null);
  const escolasIniciaisRef = useRef(escolasState);
  const periodicoFeitoRef = useRef(false);

  const [registros, setRegistros] = useState<RegistroAula[]>(() =>
    cloneEscolaSalva(escolaInicial).registros
  );
  const [emailEntries, setEmailEntries] = useState<EmailEntry[]>(() =>
    cloneEscolaSalva(escolaInicial).emails
  );
  const [materias, setMaterias] = useState<MateriaEntry[]>(() =>
    cloneEscolaSalva(escolaInicial).materias
  );
  const [indisponibilidades, setIndisponibilidades] = useState<
    IndisponibilidadeProfessor[]
  >(() => cloneEscolaSalva(escolaInicial).indisponibilidades);
  const [cargaAlvo, setCargaAlvo] = useState<CargaAlvoEntry[]>(
    () => cloneEscolaSalva(escolaInicial).cargaAlvo
  );
  const [feriados, setFeriados] = useState<FeriadoItem[]>(() =>
    cloneEscolaSalva(escolaInicial).feriados
  );
  const [compromissos, setCompromissos] = useState<CompromissoItem[]>(() =>
    cloneEscolaSalva(escolaInicial).compromissos
  );
  const [controle, setControle] = useState<Record<string, ControleRegistro>>(
    () => cloneEscolaSalva(escolaInicial).controle
  );
  const [dispatchConfig, setDispatchConfig] = useState<DispatchConfig>(() =>
    cloneEscolaSalva(escolaInicial).dispatchConfig
  );
  const [escolaConfig, setEscolaConfig] = useState<EscolaConfig>(() =>
    cloneEscolaSalva(escolaInicial).config
  );
  // Keep parser/export helpers in sync with the configured school.
  setActiveEscolaConfig(escolaConfig);

  // A escola ativa é salva automaticamente na lista a cada alteração, e a
  // lista inteira persiste. As chaves antigas continuam como espelho da
  // escola ativa (compatibilidade e rede de segurança da migração).
  useEffect(() => {
    setEscolasState((prev) =>
      replaceEscolaAtiva(prev, {
        config: escolaConfig,
        registros,
        emails: emailEntries,
        materias,
        indisponibilidades,
        cargaAlvo,
        feriados,
        compromissos,
        controle,
        dispatchConfig,
      })
    );
  }, [
    escolaConfig,
    registros,
    emailEntries,
    materias,
    indisponibilidades,
    cargaAlvo,
    feriados,
    compromissos,
    controle,
    dispatchConfig,
  ]);

  useEffect(() => {
    saveEscolasState(localStorage, escolasState);
  }, [escolasState]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.registros, JSON.stringify(registros));
  }, [registros]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.emails, JSON.stringify(emailEntries));
  }, [emailEntries]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.materias, JSON.stringify(materias));
  }, [materias]);
  useEffect(() => {
    localStorage.setItem(
      STORAGE_KEYS.indisponibilidades,
      JSON.stringify(indisponibilidades)
    );
  }, [indisponibilidades]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.cargaAlvo, JSON.stringify(cargaAlvo));
  }, [cargaAlvo]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.feriados, JSON.stringify(feriados));
  }, [feriados]);
  useEffect(() => {
    localStorage.setItem(
      STORAGE_KEYS.compromissos,
      JSON.stringify(compromissos)
    );
  }, [compromissos]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.controle, JSON.stringify(controle));
  }, [controle]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.config, JSON.stringify(dispatchConfig));
  }, [dispatchConfig]);
  useEffect(() => {
    localStorage.setItem(
      ESCOLA_CONFIG_STORAGE_KEY,
      JSON.stringify(escolaConfig)
    );
    document.title = horarioEscolarTitulo(escolaConfig);
  }, [escolaConfig]);

  // A aba Escola registra aqui como salvar um rascunho pendente antes de
  // trocar de escola, para nenhuma edição se perder na alternância.
  const escolaDraftFlushRef = useRef<
    (() => { ok: boolean; payload?: EscolaApplyPayload }) | null
  >(null);
  // Ao duplicar, a cópia nasce ativa e já abre o campo de nome/ano para
  // renomear na hora (ex.: Cópia de EMPMC → EMPMC 2027 ou EMTC).
  const [autoRenameEscolaId, setAutoRenameEscolaId] = useState<string | null>(
    null
  );

  // Google Workspace Auth state (token strictly in memory)
  const [user, setUser] = useState<User | null>(null);
  const [hasToken, setHasToken] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = initAuth(
      async (u) => {
        setUser(u);
        const tk = await getAccessToken();
        setHasToken(Boolean(tk));
        setAuthError(null);
      },
      (u) => {
        setUser(u);
        setHasToken(false);
      },
      (err) => {
        setAuthError(err.message);
      }
    );
    return () => unsub();
  }, []);

  // Responsive viewport detection for automatic mobile Cards view
  const [isMobile, setIsMobile] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(max-width: 767px)').matches;
  });
  const [gridViewOverride, setGridViewOverride] = useState<'auto' | 'cards' | 'table'>('auto');

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    setIsMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const resolvedGridView: 'cards' | 'table' =
    gridViewOverride === 'auto' ? (isMobile ? 'cards' : 'table') : gridViewOverride;

  const handleSignIn = async () => {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      const res = await googleSignIn();
      setUser(res.user);
      setHasToken(Boolean(res.accessToken));
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Falha ao conectar conta Google.'
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignInRedirect = async () => {
    setAuthError(null);
    try {
      await googleSignInWithRedirect();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Falha ao redirecionar para login Google.'
      );
    }
  };

  const handleSignOut = async () => {
    await logout();
    setUser(null);
    setHasToken(false);
  };

  const [gradeSummaryProf, setGradeSummaryProf] = useState<string | null>(null);

  const dados = useMemo(
    () => aggregateDados(registros, escolaConfig),
    [registros, escolaConfig]
  );

  // Filters state (null = all selected)
  const [selDias, setSelDias] = useState<string[] | null>(null);
  const [selHorarios, setSelHorarios] = useState<string[] | null>(null);
  const [selTurmas, setSelTurmas] = useState<string[] | null>(null);
  const [selProfessores, setSelProfessores] = useState<string[] | null>(null);
  const [selSalas, setSelSalas] = useState<string[] | null>(null);
  const [onlyConflicts, setOnlyConflicts] = useState(false);
  const [showEspeciais, setShowEspeciais] = useState(true);

  // Live clock tick (every 60s) to keep "Hoje / Agora" current
  const [nowDate, setNowDate] = useState<Date>(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNowDate(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const todayStatus = useMemo(
    () =>
      getTodayScheduleStatus(
        feriados,
        dados.dias,
        dados.horarios,
        nowDate,
        escolaConfig
      ),
    [feriados, dados.dias, dados.horarios, nowDate, escolaConfig]
  );

  // Live conflict audit across all schedule entries
  const scheduleConflicts = useMemo(
    () => detectScheduleConflicts(registros),
    [registros]
  );

  // Auditoria de cadastros da escola ativa (somente leitura). Sem
  // cadastro de salas nesta escola, salas não são conferidas.
  const auditoriaCadastros = useMemo(
    () =>
      auditarCadastros({
        config: escolaConfig,
        registros,
        emailEntries,
        materias,
        cargaAlvo,
      }),
    [escolaConfig, registros, emailEntries, materias, cargaAlvo]
  );
  const [buscaProfessorExterna, setBuscaProfessorExterna] = useState<{
    texto: string;
    nonce: number;
  } | null>(null);
  const [novoProfessorExterno, setNovoProfessorExterno] = useState<{
    nome: string;
    sigla?: string;
    nonce: number;
  } | null>(null);
  const [buscaMateriaExterna, setBuscaMateriaExterna] = useState<{
    texto: string;
    nonce: number;
  } | null>(null);
  const [novaMateriaExterna, setNovaMateriaExterna] = useState<{
    sigla: string;
    nome?: string;
    nonce: number;
  } | null>(null);

  const conflictMap = useMemo(() => {
    const map = new Map<string, ScheduleConflict[]>();
    scheduleConflicts.forEach((conflict) => {
      conflict.ocorrencias.forEach((reg) => {
        const key = `${reg.dia.trim()}|${reg.horario.trim()}|${reg.turma.trim()}`;
        const existing = map.get(key) || [];
        existing.push(conflict);
        map.set(key, existing);
      });
    });
    return map;
  }, [scheduleConflicts]);

  const isFilteringToday =
    Boolean(todayStatus.diaName) &&
    selDias !== null &&
    selDias.length === 1 &&
    normalizar(selDias[0]) === normalizar(todayStatus.diaName || '');

  const [sortCol, setSortCol] = useState<'dia' | 'horario'>('dia');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  // Global search state
  const [searchQuery, setSearchQuery] = useState('');
  const [activeMatchIndex, setActiveMatchIndex] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Edit Mode Lock (requires password 5555)
  const [isEditUnlocked, setIsEditUnlocked] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);

  const [editingCell, setEditingCell] = useState<{
    dia: string;
    horario: string;
    turma: string;
    registro?: RegistroAula;
  } | null>(null);
  const [confirmRestoreSchedule, setConfirmRestoreSchedule] = useState(false);

  // Troca assistida de aulas: modo separado da edição normal de célula.
  // Origem selecionada -> toque no destino abre a prévia; nada muda sem
  // confirmar. Esc ou o botão Cancelar saem do modo.
  const [modoTroca, setModoTroca] = useState(false);
  const [trocaOrigem, setTrocaOrigem] = useState<CelulaRef | null>(null);
  const [trocaPendente, setTrocaPendente] = useState<{
    origem: CelulaRef;
    destino: CelulaRef;
  } | null>(null);

  const sairModoTroca = () => {
    setModoTroca(false);
    setTrocaOrigem(null);
    setTrocaPendente(null);
  };

  useEffect(() => {
    if (!isEditUnlocked && modoTroca) sairModoTroca();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditUnlocked, modoTroca]);

  useEffect(() => {
    if (!modoTroca) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (trocaPendente) setTrocaPendente(null);
      else if (trocaOrigem) setTrocaOrigem(null);
      else sairModoTroca();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modoTroca, trocaOrigem, trocaPendente]);

  const handleSelectCellGrade = (cell: {
    dia: string;
    horario: string;
    turma: string;
    registro?: RegistroAula;
  }) => {
    if (!modoTroca) {
      setEditingCell(cell);
      return;
    }
    const celula: CelulaRef = {
      dia: cell.dia,
      horario: cell.horario,
      turma: cell.turma,
    };
    if (!trocaOrigem) {
      // Origem precisa ter aula; célula livre sem origem não faz nada.
      if (cell.registro) setTrocaOrigem(celula);
      return;
    }
    if (mesmaCelula(trocaOrigem, celula)) {
      setTrocaOrigem(null);
      return;
    }
    setTrocaPendente({ origem: trocaOrigem, destino: celula });
  };

  const analiseTrocaPendente = useMemo(
    () =>
      trocaPendente
        ? analisarTroca(registros, trocaPendente.origem, trocaPendente.destino)
        : null,
    [registros, trocaPendente]
  );

  const salasDisponiveis = dados.salas || [];

  const filteredResult = useMemo(() => {
    const selSalasNorm = selSalas ? new Set(selSalas.map((s) => normalizar(s))) : null;

    const filtrado = registros.filter((r) => {
      if (!showEspeciais && r.tipo === 'especial') return false;
      if (selDias && !selDias.includes(r.dia.trim())) return false;
      if (selHorarios && !selHorarios.includes(r.horario.trim())) return false;
      if (selTurmas && !selTurmas.includes(r.turma.trim())) return false;
      if (
        selProfessores &&
        !selProfessores.includes(r.professor.trim().toUpperCase())
      ) {
        return false;
      }
      if (selSalasNorm && !selSalasNorm.has(normalizar(r.salaRef))) {
        return false;
      }
      if (onlyConflicts) {
        const key = `${r.dia.trim()}|${r.horario.trim()}|${r.turma.trim()}`;
        if (!conflictMap.has(key)) return false;
      }
      return true;
    });

    const hasActiveFilter =
      !showEspeciais ||
      onlyConflicts ||
      (selDias !== null && selDias.length < dados.dias.length) ||
      (selHorarios !== null && selHorarios.length < dados.horarios.length) ||
      (selTurmas !== null && selTurmas.length < dados.turmas.length) ||
      (selProfessores !== null && selProfessores.length < dados.professores.length) ||
      (selSalas !== null && selSalas.length < salasDisponiveis.length);

    const turmasComDados = new Set(filtrado.map((r) => r.turma.trim()));
    // Configured turmas/dias/horários stay visible even when empty (new
    // school/year), unless another filter narrows the grade to records.
    const turmasVisiveis = selTurmas
      ? dados.turmas.filter((t) => selTurmas.includes(t))
      : hasActiveFilter
        ? dados.turmas.filter((t) => turmasComDados.has(t))
        : dados.turmas;

    const diasSet = new Set(filtrado.map((r) => r.dia.trim()));
    const horsSet = new Set(filtrado.map((r) => r.horario.trim()));

    const diasBase = selDias
      ? dados.dias.filter((d) => selDias.includes(d))
      : hasActiveFilter
        ? Array.from(diasSet)
        : dados.dias;
    const diasUsados = [...diasBase].sort((a, b) => {
      const ai = ordemDiaIndex(a, escolaConfig);
      const bi = ordemDiaIndex(b, escolaConfig);
      return sortCol === 'dia' && sortDir === 'desc' ? bi - ai : ai - bi;
    });

    const horariosBase = selHorarios
      ? dados.horarios.filter((h) => selHorarios.includes(h))
      : hasActiveFilter
        ? Array.from(horsSet)
        : dados.horarios;
    const horarioOrder = new Map(
      escolaConfig.horarios.map((h, i) => [normalizar(h.rotulo), i])
    );
    const horariosUsados = [...horariosBase].sort((a, b) => {
      const ai = horarioOrder.get(normalizar(a)) ?? 999;
      const bi = horarioOrder.get(normalizar(b)) ?? 999;
      const cmp =
        ai !== bi
          ? ai - bi
          : a.localeCompare(b, 'pt-BR', { numeric: true });
      return sortCol === 'horario' && sortDir === 'desc' ? -cmp : cmp;
    });

    return {
      filtrado,
      turmasVisiveis,
      diasUsados,
      horariosUsados,
      hasActiveFilter,
    };
  }, [
    registros,
    showEspeciais,
    onlyConflicts,
    conflictMap,
    selDias,
    selHorarios,
    selTurmas,
    selProfessores,
    selSalas,
    salasDisponiveis,
    dados,
    escolaConfig,
    sortCol,
    sortDir,
  ]);

  const searchTokens = useMemo(
    () =>
      normalizar(searchQuery)
        .split(/\s+/)
        .filter(Boolean),
    [searchQuery]
  );
  const searchActive = searchTokens.length > 0;

  const searchMatches = useMemo(() => {
    if (!searchActive) {
      return {
        keysList: [] as string[],
        matchedKeys: new Set<string>(),
        matchedTurmas: new Set<string>(),
      };
    }

    const mapa: Record<string, Record<string, Record<string, RegistroAula>>> = {};
    filteredResult.filtrado.forEach((r) => {
      const dk = r.dia.trim();
      const hk = r.horario.trim();
      const tk = r.turma.trim();
      if (!mapa[dk]) mapa[dk] = {};
      if (!mapa[dk][hk]) mapa[dk][hk] = {};
      mapa[dk][hk][tk] = r;
    });

    const keysList: string[] = [];
    const matchedKeys = new Set<string>();
    const matchedTurmas = new Set<string>();

    filteredResult.turmasVisiveis.forEach((t) => {
      const normTurma = normalizar(t);
      if (searchTokens.every((tok) => normTurma.includes(tok))) {
        matchedTurmas.add(t);
      }
    });

    filteredResult.diasUsados.forEach((dia) => {
      const labelDia = getLabelDia(dia);
      filteredResult.horariosUsados.forEach((hor) => {
        const slot = getHorarioAula(hor);
        filteredResult.turmasVisiveis.forEach((turma) => {
          const entry = mapa[dia]?.[hor]?.[turma];
          if (!entry) return;

          const haystack = normalizar(
            [
              entry.professor,
              entry.textoOriginal,
              entry.salaRef,
              turma,
              dia,
              labelDia,
              hor,
              slot.inicio,
              slot.fim,
            ]
              .filter(Boolean)
              .join(' ')
          );

          if (searchTokens.every((tok) => haystack.includes(tok))) {
            const key = `${dia.trim()}|${hor.trim()}|${turma.trim()}`;
            keysList.push(key);
            matchedKeys.add(key);
          }
        });
      });
    });

    return { keysList, matchedKeys, matchedTurmas };
  }, [searchActive, searchTokens, filteredResult]);

  useEffect(() => {
    setActiveMatchIndex(0);
  }, [searchQuery]);

  useEffect(() => {
    if (!searchActive || searchMatches.keysList.length === 0) return;
    if (activeMatchIndex >= searchMatches.keysList.length) {
      setActiveMatchIndex(0);
    }
  }, [activeMatchIndex, searchActive, searchMatches.keysList.length]);

  const activeMatchKey =
    searchActive && searchMatches.keysList.length > 0
      ? searchMatches.keysList[activeMatchIndex % searchMatches.keysList.length]
      : null;

  useEffect(() => {
    if (!activeMatchKey || activeTab !== 'grade') return;
    const timer = setTimeout(() => {
      const el = document.querySelector<HTMLElement>(
        `[data-match-key="${CSS.escape(activeMatchKey)}"]`
      );
      el?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    }, 40);
    return () => clearTimeout(timer);
  }, [activeMatchKey, activeTab]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        setEditingCell(null);
        setActiveTab('workspace');
        setSheetsModalTab('export');
        setSheetsModalOpen(true);
        return;
      }

      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        const isEditable =
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          (e.target as HTMLElement | null)?.isContentEditable;
        if (!isEditable) {
          e.preventDefault();
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const stepMatch = (delta: number) => {
    const total = searchMatches.keysList.length;
    if (total === 0) return;
    if (activeTab !== 'grade') setActiveTab('grade');
    setActiveMatchIndex((prev) => (prev + delta + total) % total);
  };

  const limparFiltros = () => {
    setSelDias(null);
    setSelHorarios(null);
    setSelTurmas(null);
    setSelProfessores(null);
    setSelSalas(null);
    setOnlyConflicts(false);
    setShowEspeciais(true);
    setSearchQuery('');
  };

  // Navegação de um item da auditoria até o lugar da correção. Só
  // navega/pré-preenche: nenhuma correção é feita em silêncio.
  const handleAcaoAuditoria = (acao: AcaoAuditoria) => {
    const nonce = Date.now();
    if (acao.aba === 'grade') {
      limparFiltros();
      if (acao.registro) {
        setSelDias([acao.registro.dia]);
        setSelHorarios([acao.registro.horario]);
        setActiveTab('grade');
        setEditingCell({
          dia: acao.registro.dia,
          horario: acao.registro.horario,
          turma: acao.registro.turma,
          registro: acao.registro,
        });
      } else if (acao.professores?.length) {
        setSelProfessores(acao.professores);
        setActiveTab('grade');
      } else if (acao.turma) {
        const turmaGrade =
          dados.turmas.find(
            (t) => normalizar(t) === normalizar(acao.turma!)
          ) || acao.turma;
        setSelTurmas([turmaGrade]);
        setActiveTab('grade');
      } else {
        setActiveTab('grade');
      }
      return;
    }
    if (acao.aba === 'professores') {
      if (acao.cadastrarProfessor !== undefined) {
        setNovoProfessorExterno({
          nome: acao.cadastrarProfessor,
          sigla: acao.sigla,
          nonce,
        });
      } else if (acao.buscaProfessor) {
        setBuscaProfessorExterna({ texto: acao.buscaProfessor, nonce });
      }
      setActiveTab('professores');
      return;
    }
    if (acao.aba === 'materias') {
      if (acao.cadastrarMateriaSigla) {
        setNovaMateriaExterna({
          sigla: acao.cadastrarMateriaSigla,
          nome: acao.cadastrarMateriaNome,
          nonce,
        });
      } else if (acao.buscaMateria) {
        setBuscaMateriaExterna({ texto: acao.buscaMateria, nonce });
      }
      setActiveTab('materias');
      return;
    }
    // Gerador: leva à carga-alvo.
    setActiveTab('gerador');
    setTimeout(() => {
      document
        .getElementById('carga-alvo-panel')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleToggleHoje = () => {
    if (!todayStatus.diaName) return;
    if (isFilteringToday) {
      setSelDias(null);
    } else {
      setSelDias([todayStatus.diaName]);
      setOnlyConflicts(false);
    }
  };

  const handleToggleSort = (col: 'dia' | 'horario') => {
    if (sortCol === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortCol(col);
      setSortDir('asc');
    }
  };

  const handleLegendClick = (prof: string) => {
    if (selProfessores && selProfessores.length === 1 && selProfessores[0] === prof) {
      setSelProfessores(null);
    } else {
      setSelProfessores([prof]);
    }
  };

  const handleSaveCell = (
    dia: string,
    horario: string,
    turma: string,
    rawText: string
  ) => {
    if (!isEditUnlocked) return;
    setRegistros((prev) => {
      const filtered = prev.filter(
        (r) => !(r.dia === dia && r.horario === horario && r.turma === turma)
      );
      if (!rawText) return filtered;
      const parsed = parseCellToRegistro(dia, horario, turma, rawText);
      return parsed ? [...filtered, parsed] : filtered;
    });
  };

  const handleRenameProfessor = (
    nomeAntigo: string,
    nomeNovo: string,
    emailNovo: string
  ) => {
    const result = renameProfessor(
      { registros, emailEntries, controle },
      nomeAntigo,
      nomeNovo,
      emailNovo
    );
    setRegistros(result.registros);
    setEmailEntries(result.emailEntries);
    setControle(result.controle);
    setIndisponibilidades((prev) =>
      renomearProfessorIndisponibilidade(prev, nomeAntigo, nomeNovo)
    );
    setCargaAlvo((prev) =>
      renomearProfessorCargaAlvo(prev, nomeAntigo, nomeNovo)
    );
    setCompromissos((prev) =>
      renomearProfessorCompromissos(prev, nomeAntigo, nomeNovo)
    );
    setSelProfessores((prev) =>
      prev?.map((prof) =>
        normalizar(prof) === normalizar(nomeAntigo) ? nomeNovo : prof
      ) ?? prev
    );
    return {
      aulasAtualizadas: result.aulasAtualizadas,
      merged: result.merged,
    };
  };

  const handleRenameMateria = (
    siglaAntiga: string,
    nomeNovo: string,
    siglaNova: string
  ) => {
    const result = renameMateria(
      { materias, registros, emailEntries, controle },
      siglaAntiga,
      nomeNovo,
      siglaNova
    );
    setMaterias(result.materias);
    setRegistros(result.registros);
    setEmailEntries(result.emailEntries);
    setControle(result.controle);
    setCargaAlvo((prev) =>
      renomearMateriaCargaAlvo(prev, siglaAntiga, siglaNova)
    );
    return {
      aulasAtualizadas: result.aulasAtualizadas,
      professoresAtualizados: result.professoresAtualizados,
      merged: result.merged,
    };
  };

  const handleMarkSent = (nomeOriginal: string, email: string) => {
    const chave = normalizar(nomeOriginal);
    const agora = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const dataEnvio = `${pad(agora.getDate())}/${pad(agora.getMonth() + 1)}/${agora.getFullYear()} ${pad(
      agora.getHours()
    )}:${pad(agora.getMinutes())}`;
    setControle((prev) => ({
      ...prev,
      [chave]: {
        chaveNormalizada: chave,
        nomeOriginal,
        email,
        dataEnvio,
        status: 'OK',
      },
    }));
  };

  const activeFilterSummary = useMemo(() => {
    const items: string[] = [];
    if (selDias !== null) items.push(`Dia (${selDias.length})`);
    if (selHorarios !== null) items.push(`Horário (${selHorarios.length})`);
    if (selTurmas !== null) items.push(`Turma (${selTurmas.length})`);
    if (selProfessores !== null) items.push(`Professor (${selProfessores.length})`);
    if (selSalas !== null) items.push(`Sala (${selSalas.length})`);
    if (onlyConflicts) items.push('Apenas conflitos');
    if (!showEspeciais) items.push('Sem atividades especiais');
    return items;
  }, [selDias, selHorarios, selTurmas, selProfessores, selSalas, onlyConflicts, showEspeciais]);

  // PDF da grade: filtrada da tela (exportação original), por turma
  // (todas ou uma) ou por professor (todos ou um) — uma página A4 por
  // turma/professor, sempre clara para impressão.
  const handleExportPDF = (opcao: OpcaoExportarPdf) => {
    setExportarPdfOpen(false);
    if (opcao.tipo === 'filtrada') {
      exportScheduleToPDF({
        registros: filteredResult.filtrado,
        turmasVisiveis: filteredResult.turmasVisiveis,
        diasUsados: filteredResult.diasUsados,
        horariosUsados: filteredResult.horariosUsados,
        coresProf: dados.cores,
        activeFilterSummary,
      });
      return;
    }
    exportGradeToPDF({
      registros,
      config: escolaConfig,
      materias,
      modo: opcao.tipo,
      selecao: opcao.selecao,
      professores: mergeProfessores(dados.professores, emailEntries),
      coresProf: dados.cores,
    });
  };

  const handleApplyEscola = (payload: EscolaApplyPayload) => {
    // Ações em lote da aba Escola (importar horário substituindo a grade,
    // salvar configurações removendo aulas) guardam a versão atual antes.
    if (payload.motivoSnapshot) snapshotAtual(payload.motivoSnapshot);
    const clean = sanitizeEscolaConfig(payload.config);
    setActiveEscolaConfig(clean);
    setEscolaConfig(clean);
    setRegistros(payload.registros);
    if (payload.emails) setEmailEntries(payload.emails);
    if (payload.materias) setMaterias(payload.materias);
    if (payload.indisponibilidades)
      setIndisponibilidades(payload.indisponibilidades);
    if (payload.cargaAlvo) setCargaAlvo(payload.cargaAlvo);
    if (payload.feriados) setFeriados(payload.feriados);
    if (payload.dispatchConfig) setDispatchConfig(payload.dispatchConfig);
    if (payload.limparControle) setControle({});
    limparFiltros();
  };

  // ---- Várias escolas salvas ----
  // Pacote atual da tela, com um payload recém-aplicado por cima quando a
  // aba Escola acabou de salvar um rascunho (estado ainda não propagou).
  const pacoteAtual = (override?: EscolaApplyPayload): EscolaPacote => ({
    config: override ? sanitizeEscolaConfig(override.config) : escolaConfig,
    registros: override ? override.registros : registros,
    emails: override?.emails ?? emailEntries,
    materias: override?.materias ?? materias,
    indisponibilidades: override?.indisponibilidades ?? indisponibilidades,
    cargaAlvo: override?.cargaAlvo ?? cargaAlvo,
    feriados: override?.feriados ?? feriados,
    compromissos,
    controle: override?.limparControle ? {} : controle,
    dispatchConfig: override?.dispatchConfig ?? dispatchConfig,
  });

  const sincronizarAtiva = (override?: EscolaApplyPayload): EscolasState =>
    replaceEscolaAtiva(escolasState, pacoteAtual(override));

  // ---- Backup automático / histórico de versões ----
  const escolaAtualSalva = (): EscolaSalva =>
    ({
      ...pacoteAtual(),
      id: escolasState.ativaId,
      atualizadoEm: new Date().toISOString(),
    }) as EscolaSalva;

  const registrarSnapshot = (escola: EscolaSalva, motivo: MotivoSnapshot) => {
    const result = addSnapshot(
      localStorage,
      historicoRef.current,
      escola,
      motivo
    );
    historicoRef.current = result.snapshots;
    setHistorico(result.snapshots);
    setHistoricoAviso(
      result.ok
        ? null
        : 'O armazenamento local está cheio e não foi possível guardar a versão de backup desta ação. Exporte um backup JSON na aba Escola e apague versões antigas do histórico.'
    );
  };

  const snapshotAtual = (motivo: MotivoSnapshot) =>
    registrarSnapshot(escolaAtualSalva(), motivo);

  // Backup periódico ao abrir: uma versão por dia por escola, só se ela
  // mudou desde a versão mais recente guardada.
  useEffect(() => {
    if (periodicoFeitoRef.current) return;
    periodicoFeitoRef.current = true;
    escolasIniciaisRef.current.escolas.forEach((escola) => {
      if (deveCriarSnapshotPeriodico(historicoRef.current, escola)) {
        registrarSnapshot(escola, 'periodico');
      }
    });
    // Só na abertura; registrarSnapshot lê o ref do histórico.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const desfazerSnapshot = useMemo(
    () => proximoDesfazer(historico, escolaAtualSalva()),
    // escolaAtualSalva lê o pacote atual da tela.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      historico,
      escolasState.ativaId,
      escolaConfig,
      registros,
      emailEntries,
      materias,
      indisponibilidades,
      cargaAlvo,
      feriados,
      compromissos,
      controle,
      dispatchConfig,
    ]
  );

  const restaurarSnapshot = (
    snapshot: SnapshotEscola,
    motivoPre: MotivoSnapshot
  ) => {
    const base = sincronizarAtiva();
    // Restaurar não apaga o histórico: o estado atual da escola-alvo
    // (quando ela ainda existe) vira uma nova versão antes.
    const alvoAtual =
      snapshot.escolaId === escolasState.ativaId
        ? escolaAtualSalva()
        : base.escolas.find((e) => e.id === snapshot.escolaId);
    if (alvoAtual) registrarSnapshot(alvoAtual, motivoPre);
    const next = planejarRestauracao(base, snapshot);
    ativarEscola(next, next.ativaId);
  };

  const handleRestoreSnapshot = (snapshotId: string) => {
    const snapshot = historicoRef.current.find((s) => s.id === snapshotId);
    if (snapshot) restaurarSnapshot(snapshot, 'antes-restaurar');
  };

  const handleUndoHistorico = () => {
    const snapshot = proximoDesfazer(
      historicoRef.current,
      escolaAtualSalva()
    );
    if (snapshot) restaurarSnapshot(snapshot, 'antes-desfazer');
  };

  const handleManualSnapshot = () => snapshotAtual('manual');

  const handleDeleteSnapshot = (snapshotId: string) => {
    const restantes = historicoRef.current.filter(
      (s) => s.id !== snapshotId
    );
    const result = saveHistorico(localStorage, restantes);
    historicoRef.current = result.snapshots;
    setHistorico(result.snapshots);
  };

  const ativarEscola = (state: EscolasState, id: string) => {
    const alvo = state.escolas.find((e) => e.id === id) || getEscolaAtiva(state);
    const copia = cloneEscolaSalva(alvo);
    setEscolasState({ ...state, ativaId: alvo.id });
    setActiveEscolaConfig(copia.config);
    setEscolaConfig(copia.config);
    setRegistros(copia.registros);
    setEmailEntries(copia.emails);
    setMaterias(copia.materias);
    setIndisponibilidades(copia.indisponibilidades);
    setCargaAlvo(copia.cargaAlvo);
    setFeriados(copia.feriados);
    setCompromissos(copia.compromissos);
    setControle(copia.controle);
    setDispatchConfig(copia.dispatchConfig);
    setEditingCell(null);
    setGradeSummaryProf(null);
    limparFiltros();
  };

  const handleSwitchEscola = (id: string, override?: EscolaApplyPayload) => {
    if (id === escolasState.ativaId && !override) return;
    ativarEscola(sincronizarAtiva(override), id);
  };

  // Troca pelo seletor do topo: salva antes qualquer rascunho da aba Escola.
  const handleSwitchEscolaTopo = (id: string) => {
    if (id === escolasState.ativaId) return;
    const flush = escolaDraftFlushRef.current?.();
    if (flush && !flush.ok) {
      setActiveTab('escola');
      return;
    }
    handleSwitchEscola(id, flush?.payload);
  };

  const handleCreateEscola = (
    pacote: EscolaPacote,
    override?: EscolaApplyPayload
  ) => {
    const nova = createEscolaSalva(pacote);
    const next = addEscolas(sincronizarAtiva(override), [nova], 'last');
    ativarEscola(next, nova.id);
  };

  const handleDuplicateEscola = (
    id: string,
    override?: EscolaApplyPayload
  ) => {
    const synced = sincronizarAtiva(override);
    const origem =
      synced.escolas.find((e) => e.id === id) || getEscolaAtiva(synced);
    const copia = duplicateEscola(origem);
    ativarEscola(addEscolas(synced, [copia], 'last'), copia.id);
    setAutoRenameEscolaId(copia.id);
    setActiveTab('escola');
  };

  const handleRenameEscola = (
    id: string,
    nomeEscola: string,
    anoLetivo: number
  ) => {
    const synced = sincronizarAtiva();
    const next = renameEscola(synced, id, nomeEscola, anoLetivo);
    setEscolasState(next);
    if (id === escolasState.ativaId) {
      const ativa = getEscolaAtiva(next);
      setActiveEscolaConfig(ativa.config);
      setEscolaConfig(cloneEscolaConfig(ativa.config));
    }
  };

  const handleDeleteEscola = (id: string, override?: EscolaApplyPayload) => {
    // Excluir a ativa dispensa sincronizar o pacote dela; excluir outra
    // preserva primeiro as alterações atuais da ativa.
    const base =
      id === escolasState.ativaId ? escolasState : sincronizarAtiva(override);
    // A escola excluída fica guardada no histórico e pode ser restaurada
    // (recriada) depois pela aba Escola.
    const alvo =
      id === escolasState.ativaId
        ? escolaAtualSalva()
        : base.escolas.find((e) => e.id === id);
    if (alvo) registrarSnapshot(alvo, 'excluir-escola');
    const next = removeEscola(base, id);
    ativarEscola(next, next.ativaId);
  };

  const handleImportEscolas = (
    novas: EscolaSalva[],
    override?: EscolaApplyPayload
  ) => {
    if (!novas.length) return;
    snapshotAtual('importar-backup');
    const next = addEscolas(sincronizarAtiva(override), novas, 'last');
    ativarEscola(next, next.ativaId);
  };

  return (
    <>
    <div className="app-shell min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors">
      {/* Top Bar — 3-Zone Contract */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800 no-print pt-safe">
        <div className="max-w-[1400px] mx-auto px-3 sm:px-6 py-2 sm:py-0 sm:h-16 flex flex-wrap items-center justify-between gap-2 sm:gap-8">
          <a
            href="#grade"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('grade');
            }}
            className="inline-flex items-center gap-2 text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 order-1"
          >
            <img
              src={`${import.meta.env.BASE_URL}icons/icon-192.png`}
              alt=""
              width={28}
              height={28}
              className="w-7 h-7 rounded-md shrink-0 shadow-2xs"
            />
            <span>{escolaTitulo(escolaConfig)}</span>
          </a>

          <label className="order-2 sm:order-2 flex items-center gap-1.5 shrink-0">
            <span className="sr-only">Escola ativa</span>
            <select
              aria-label="Escola ativa"
              value={escolasState.ativaId}
              onChange={(e) => handleSwitchEscolaTopo(e.target.value)}
              className="max-w-[170px] sm:max-w-[220px] px-2 py-1.5 text-xs sm:text-sm font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600 cursor-pointer"
            >
              {escolasState.escolas.map((escola) => (
                <option key={escola.id} value={escola.id}>
                  {escolaTitulo(escola.config)}
                </option>
              ))}
            </select>
          </label>

          <nav className="order-3 sm:order-2 w-full sm:w-auto flex items-center gap-4 sm:gap-6 overflow-x-auto no-scrollbar border-t border-slate-100 dark:border-slate-800 sm:border-t-0 pt-1 sm:pt-0">
            {(
              [
                { key: 'grade', label: 'Grade Horária' },
                { key: 'quadro', label: 'Modo Quadro' },
                { key: 'gerador', label: 'Gerador' },
                { key: 'professores', label: 'Professores' },
                { key: 'materias', label: 'Matérias' },
                {
                  key: 'auditoria',
                  label: 'Auditoria',
                  badge: auditoriaCadastros.total || undefined,
                },
                { key: 'feriados', label: 'Calendário' },
                { key: 'workspace', label: 'Envios & Agenda' },
                { key: 'escola', label: 'Escola' },
                { key: 'sobre', label: 'Sobre' },
              ] as { key: TabKey; label: string; badge?: number }[]
            ).map((item) => {
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`py-2 sm:py-5 text-xs sm:text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                    active
                      ? 'border-blue-600 dark:border-blue-400 text-blue-700 dark:text-blue-400'
                      : 'border-transparent text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                  {item.badge ? (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0 order-2 sm:order-3 flex items-center gap-2">
            {pwa.canInstall && (
              <button
                type="button"
                onClick={pwa.promptInstall}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded-md hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title={`Instalar ${escolaTitulo(escolaConfig)} no dispositivo`}
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Instalar App</span>
                <span className="sm:hidden">Instalar</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => imprimirFolha({ tipo: 'grade' })}
              aria-label="Imprimir grade em uma página preenchida"
              title="Imprimir grade em uma página preenchida"
              className="inline-flex items-center justify-center w-10 h-10 text-white bg-slate-900 dark:bg-blue-600 rounded-md hover:bg-slate-800 dark:hover:bg-blue-700 transition-colors shrink-0 cursor-pointer"
            >
              <Printer className="w-5 h-5" aria-hidden />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-[1400px] mx-auto px-3 sm:px-6 py-4 sm:py-6 pb-8 sm:pb-10 overflow-x-hidden pb-safe">
        <PWAStatusBanners
          isOnline={pwa.isOnline}
          updateAvailable={pwa.updateAvailable}
          onApplyUpdate={pwa.applyUpdate}
        />

        {authError && activeTab !== 'workspace' && (
          <div className="mb-4 px-4 py-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-md text-xs text-red-700 dark:text-red-300 flex items-center justify-between no-print">
            <span>{authError}</span>
            <button
              type="button"
              onClick={() => setAuthError(null)}
              className="text-red-500 hover:text-red-700 dark:hover:text-red-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Top Global Search + Workspace Controls (fora do Modo Quadro,
            que é somente leitura para TV) */}
        {activeTab !== 'quadro' && (
        <div className="mb-5 space-y-2.5 no-print">
          {/* Global Search Bar */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-3 sm:px-3.5 py-2.5 flex flex-wrap items-center gap-2.5 shadow-2xs">
            <div className="relative w-full sm:flex-1 sm:min-w-[240px] flex items-center min-w-0">
              <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setSearchQuery('');
                    searchInputRef.current?.blur();
                  } else if (e.key === 'Enter' && searchQuery.trim()) {
                    e.preventDefault();
                    if (activeTab !== 'grade') {
                      setActiveTab('grade');
                    } else {
                      stepMatch(e.shiftKey ? -1 : 1);
                    }
                  }
                }}
                placeholder="Pesquisar aula, professor, turma, sala ou horário... (atalho /)"
                aria-label="Pesquisa global na grade"
                className="w-full pl-9 pr-8 py-1.5 text-sm bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Limpar pesquisa"
                  className="absolute right-2 p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {searchActive && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold tabular-nums ${
                    searchMatches.keysList.length > 0
                      ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {searchMatches.keysList.length > 0
                    ? `${activeMatchIndex + 1} de ${searchMatches.keysList.length} encontrado(s)`
                    : 'Nenhum resultado na grade'}
                </span>

                {searchMatches.keysList.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => stepMatch(-1)}
                      title="Resultado anterior"
                      className="p-1.5 text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => stepMatch(1)}
                      title="Próximo resultado"
                      className="p-1.5 text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}

                {activeTab !== 'grade' && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('grade')}
                    className="px-2.5 py-1 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors cursor-pointer"
                  >
                    Ver na Grade
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Workspace Control Bar: Edit Mode Lock + Dark Mode Toggle */}
          <div className="px-4 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              {isEditUnlocked ? (
                <>
                  <Unlock className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <span>
                    <strong className="text-emerald-800 dark:text-emerald-300">
                      Edição ativada
                    </strong>{' '}
                    · Alterações de grade, emails, feriados e envios liberadas
                  </span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                  <span>
                    <strong className="text-slate-800 dark:text-slate-100">
                      Modo visualização
                    </strong>{' '}
                    · Edição protegida por senha
                  </span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('workspace');
                  setSheetsModalTab('export');
                  setSheetsModalOpen(true);
                }}
                title="Abrir exportação e sincronização Google Sheets (Ctrl+S)"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-md hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Google Sheets
                <kbd className="hidden sm:inline-block px-1 py-0.5 text-[10px] font-mono bg-white/80 dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 rounded">
                  Ctrl+S
                </kbd>
              </button>

              <button
                type="button"
                onClick={() => setIsDark((prev) => !prev)}
                aria-label={isDark ? 'Ativar modo claro' : 'Ativar modo escuro'}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isDark ? (
                  <>
                    <Sun className="w-3.5 h-3.5 text-amber-400" />
                    Modo Claro
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5 text-slate-600" />
                    Modo Escuro
                  </>
                )}
              </button>

              {isEditUnlocked ? (
                <button
                  type="button"
                  onClick={() => setIsEditUnlocked(false)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" />
                  Bloquear Edição
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setPasswordModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded-md hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" />
                  Ativar Edição
                </button>
              )}
            </div>
          </div>
        </div>
        )}

        {activeTab === 'quadro' && (
          <ModoQuadroView
            key={escolasState.ativaId}
            config={escolaConfig}
            registros={registros}
            feriados={feriados}
            compromissos={compromissos}
            nomeEscola={escolaTitulo(escolaConfig)}
            isDark={isDark}
            onToggleTema={() => setIsDark((prev) => !prev)}
          />
        )}

        {activeTab === 'grade' && (
          <div className="space-y-5">
            <CompartilharLinkPanel
              key={`link-${escolasState.ativaId}`}
              config={escolaConfig}
              registros={registros}
              turmas={dados.turmas}
              professores={mergeProfessores(dados.professores, emailEntries)}
            />
            {/* Print-only Header */}
            <div className="hidden print-only mb-3">
              <h1 className="text-lg font-bold text-slate-900">
                {horarioEscolarTitulo(escolaConfig)}
              </h1>
              <p className="text-xs text-slate-600">
                Turmas: {filteredResult.turmasVisiveis.join(' · ')}
              </p>
            </div>

            {/* Live "Hoje / Agora" & Conflict Status Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg no-print">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300 min-w-0">
                {todayStatus.isHoliday ? (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 font-semibold">
                    <CalendarOff className="w-3.5 h-3.5 shrink-0" />
                    Feriado
                  </span>
                ) : todayStatus.horarioAtual ? (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 font-semibold">
                    <span className="w-2 h-2 rounded-full bg-blue-600 dark:bg-blue-400 animate-pulse" />
                    Agora
                  </span>
                ) : (
                  <Clock className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
                )}
                <span className="tabular-nums">
                  <strong className="text-slate-900 dark:text-slate-100 capitalize">
                    {todayStatus.diaLabel}
                  </strong>{' '}
                  ({todayStatus.dateBR}) · {todayStatus.statusTexto}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {todayStatus.diaName && (
                  <button
                    type="button"
                    onClick={handleToggleHoje}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isFilteringToday
                        ? 'bg-blue-600 border-blue-600 text-white hover:bg-blue-700'
                        : 'bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60'
                    }`}
                  >
                    <CalendarCheck className="w-3.5 h-3.5" />
                    {isFilteringToday ? 'Mostrando Hoje' : 'Ver Hoje'}
                  </button>
                )}

                {scheduleConflicts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setOnlyConflicts((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      onlyConflicts
                        ? 'bg-red-600 border-red-600 text-white hover:bg-red-700'
                        : 'bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/60'
                    }`}
                    title="Filtrar grade para exibir apenas aulas com conflito de professor ou sala"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {scheduleConflicts.length} conflito(s)
                  </button>
                )}
              </div>
            </div>

            {/* Alerta de conflitos da grade manual (só sinaliza) */}
            <GradeConflictAlert
              conflitos={scheduleConflicts}
              onFilterSlotInGrid={(dia, horario) => {
                const diaGrade =
                  dados.dias.find(
                    (d) => normalizar(d) === normalizar(dia)
                  ) || dia;
                const horarioGrade =
                  dados.horarios.find(
                    (h) => normalizar(h) === normalizar(horario)
                  ) || horario;
                setSelDias([diaGrade]);
                setSelHorarios([horarioGrade]);
                setOnlyConflicts(true);
              }}
              onEditConflictCell={(registro) =>
                setEditingCell({
                  dia: registro.dia,
                  horario: registro.horario,
                  turma: registro.turma,
                  registro,
                })
              }
            />

            {/* Filters Panel */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 sm:p-5 space-y-4 no-print">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4 items-end">
                <MultiSelectDropdown
                  id="dia"
                  label="Dia da Semana"
                  allLabel="Todos os dias"
                  options={dados.dias.map((d) => ({
                    value: d,
                    label:
                      todayStatus.diaName &&
                      normalizar(d) === normalizar(todayStatus.diaName)
                        ? `${getLabelDia(d)} (Hoje)`
                        : getLabelDia(d),
                  }))}
                  selected={selDias}
                  onChange={setSelDias}
                />

                <MultiSelectDropdown
                  id="horario"
                  label="Horário"
                  allLabel="Todos os horários"
                  options={dados.horarios.map((h) => {
                    const t = getHorarioAula(h);
                    return {
                      value: h,
                      label:
                        t.inicio !== '--:--' ? `${h} (${t.inicio}–${t.fim})` : h,
                    };
                  })}
                  selected={selHorarios}
                  onChange={setSelHorarios}
                />

                <MultiSelectDropdown
                  id="turma"
                  label="Turma"
                  allLabel="Todas as turmas"
                  options={dados.turmas.map((t) => ({ value: t, label: t }))}
                  selected={selTurmas}
                  onChange={setSelTurmas}
                />

                <MultiSelectDropdown
                  id="professor"
                  label="Professor"
                  allLabel="Todos os professores"
                  searchable
                  searchPlaceholder="Buscar professor..."
                  options={dados.professores.map((p) => ({
                    value: p,
                    label: capitalize(p),
                    color: dados.cores[p],
                  }))}
                  selected={selProfessores}
                  onChange={setSelProfessores}
                />

                <MultiSelectDropdown
                  id="sala"
                  label="Sala / Espaço"
                  allLabel="Todas as salas"
                  searchable
                  searchPlaceholder="Buscar sala..."
                  options={salasDisponiveis.map((s) => ({
                    value: s,
                    label: s,
                  }))}
                  selected={selSalas}
                  onChange={setSelSalas}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    {activeFilterSummary.length === 0 ? (
                      'Nenhum filtro ativo'
                    ) : (
                      <>
                        Filtros ativos:{' '}
                        <strong className="text-slate-800 dark:text-slate-200">
                          {activeFilterSummary.join(' · ')}
                        </strong>
                      </>
                    )}
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={showEspeciais}
                      onChange={(e) => setShowEspeciais(e.target.checked)}
                      className="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-600 text-blue-600"
                    />
                    Exibir atividades especiais (Vivência, Conexão, GC, MU, IC)
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!isEditUnlocked) {
                        setPasswordModalOpen(true);
                        return;
                      }
                      if (modoTroca) sairModoTroca();
                      else setModoTroca(true);
                    }}
                    aria-pressed={modoTroca}
                    title={
                      isEditUnlocked
                        ? 'Trocar duas aulas de lugar com prévia e checagem de conflitos'
                        : 'Desbloqueie a edição para trocar aulas'
                    }
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      modoTroca
                        ? 'bg-blue-600 border-blue-600 text-white hover:bg-blue-700'
                        : 'text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/60'
                    }`}
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                    Trocar aulas
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportarPdfOpen(true)}
                    disabled={registros.length === 0}
                    title="Exportar PDF: por turma, por professor ou grade filtrada da tela"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    Exportar PDF
                  </button>
                  {isEditUnlocked && (
                    <button
                      type="button"
                      onClick={() => setConfirmRestoreSchedule(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700 rounded-md hover:border-slate-300 dark:hover:border-slate-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Restaurar original
                    </button>
                  )}
                  {filteredResult.hasActiveFilter && (
                    <button
                      type="button"
                      onClick={limparFiltros}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded-md hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      Limpar tudo
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* Interactive Professor Legend */}
            {dados.professores.length > 0 && (
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-3.5 sm:px-5 py-3 sm:py-4 no-print">
                <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4 mb-2 sm:mb-2.5">
                  <h2 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Professores — clique para filtrar
                    <span className="hidden sm:inline"> na grade</span>
                  </h2>
                  <div className="flex items-center gap-3">
                    {selProfessores && selProfessores.length === 1 && (
                      <button
                        type="button"
                        onClick={() => setGradeSummaryProf(selProfessores[0])}
                        className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        <BarChart3 className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">
                          Resumo de carga ({capitalize(selProfessores[0])})
                        </span>
                        <span className="sm:hidden">Carga</span>
                      </button>
                    )}
                    {selProfessores && (
                      <button
                        type="button"
                        onClick={() => setSelProfessores(null)}
                        className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        Mostrar todos
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setLegendExpanded((prev) => !prev)}
                      className="sm:hidden inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      {legendExpanded ? (
                        <>
                          Recolher <ChevronUp className="w-3.5 h-3.5" />
                        </>
                      ) : (
                        <>
                          Expandir <ChevronDown className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
                <div
                  className={`flex gap-1.5 ${
                    legendExpanded
                      ? 'flex-wrap'
                      : 'flex-nowrap overflow-x-auto no-scrollbar pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0'
                  }`}
                >
                  {dados.professores.map((prof) => {
                    const cor = dados.cores[prof] || '#1a73e8';
                    const textColor = isDark ? lightenHex(cor, 0.5) : cor;
                    const isInactive =
                      selProfessores !== null && !selProfessores.includes(prof);
                    const isIsolated =
                      selProfessores !== null &&
                      selProfessores.length === 1 &&
                      selProfessores[0] === prof;

                    return (
                      <button
                        key={prof}
                        type="button"
                        onClick={() => handleLegendClick(prof)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:py-1 rounded text-xs font-semibold border transition-opacity whitespace-nowrap shrink-0 cursor-pointer ${
                          isInactive ? 'opacity-30' : 'opacity-100'
                        } ${isIsolated ? 'ring-2 ring-offset-1 ring-blue-600 dark:ring-offset-slate-900' : ''}`}
                        style={{
                          backgroundColor: isDark ? `${cor}26` : `${cor}14`,
                          borderColor: `${cor}${isDark ? '66' : '45'}`,
                          color: textColor,
                        }}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: textColor }}
                        />
                        {capitalize(prof)}
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Metadata Line + Mobile/Desktop View Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 px-1 no-print tabular-nums">
              <span>
                Exibindo <strong className="text-slate-800 dark:text-slate-200">{filteredResult.diasUsados.length}</strong> dia(s) ·{' '}
                <strong className="text-slate-800 dark:text-slate-200">{filteredResult.horariosUsados.length}</strong> horário(s) ·{' '}
                <strong className="text-slate-800 dark:text-slate-200">{filteredResult.turmasVisiveis.length}</strong> turma(s) ·{' '}
                <strong className="text-slate-800 dark:text-slate-200">{filteredResult.filtrado.length}</strong> registro(s)
              </span>

              <div className="flex items-center gap-3 flex-wrap">
                <span className="hidden sm:inline">
                  {isEditUnlocked
                    ? 'Clique em qualquer célula da grade para editar'
                    : 'Clique em qualquer célula para visualizar detalhes'}
                </span>

                <div
                  className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5"
                  role="group"
                  aria-label="Modo de visualização da grade"
                >
                  <button
                    type="button"
                    onClick={() => setGridViewOverride('cards')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                      resolvedGridView === 'cards'
                        ? 'bg-slate-900 dark:bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    Cartões
                  </button>
                  <button
                    type="button"
                    onClick={() => setGridViewOverride('table')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                      resolvedGridView === 'table'
                        ? 'bg-slate-900 dark:bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Table2 className="w-3.5 h-3.5" />
                    Tabela
                  </button>
                </div>
              </div>
            </div>

            {modoTroca && (
              <section
                className="bg-blue-50/80 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/70 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center gap-2 no-print"
                aria-label="Modo trocar aulas"
              >
                <ArrowLeftRight className="w-4 h-4 text-blue-700 dark:text-blue-300 shrink-0" />
                <span className="text-sm text-blue-900 dark:text-blue-100">
                  {trocaOrigem ? (
                    <>
                      Origem:{' '}
                      <strong>
                        {descreverCelula(
                          trocaOrigem,
                          registros.find(
                            (r) => chaveCelula(r) === chaveCelula(trocaOrigem)
                          )
                        )}
                      </strong>
                      {' — agora toque na célula de destino (outra aula ou horário livre).'}
                    </>
                  ) : (
                    'Modo trocar aulas: toque na aula de origem.'
                  )}
                </span>
                {trocaOrigem && (
                  <button
                    type="button"
                    onClick={() => setTrocaOrigem(null)}
                    className="px-2 py-1 text-xs font-medium text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 rounded hover:bg-blue-100 dark:hover:bg-blue-950/60 transition-colors cursor-pointer"
                  >
                    Limpar origem
                  </button>
                )}
                <button
                  type="button"
                  onClick={sairModoTroca}
                  className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-blue-600 rounded hover:bg-blue-700 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Sair do modo troca
                </button>
              </section>
            )}

            {/* Weekly Timetable Matrix / Mobile Cards */}
            <ScheduleGrid
              registros={filteredResult.filtrado}
              turmasVisiveis={filteredResult.turmasVisiveis}
              diasUsados={filteredResult.diasUsados}
              horariosUsados={filteredResult.horariosUsados}
              coresProf={dados.cores}
              isDark={isDark}
              viewMode={resolvedGridView}
              searchActive={searchActive}
              matchedKeys={searchMatches.matchedKeys}
              activeMatchKey={activeMatchKey}
              matchedTurmas={searchMatches.matchedTurmas}
              sortCol={sortCol}
              sortDir={sortDir}
              todayDia={todayStatus.diaName}
              currentHorario={todayStatus.horarioAtual}
              conflictMap={conflictMap}
              swapMode={modoTroca}
              swapOriginKey={trocaOrigem ? chaveCelula(trocaOrigem) : null}
              onToggleSort={handleToggleSort}
              onSelectCell={handleSelectCellGrade}
              onResetFilters={limparFiltros}
            />
          </div>
        )}

        {activeTab === 'professores' && (
          <div className="space-y-6">
            <SimuladorFaltaPanel
              key={escolasState.ativaId}
              registros={registros}
              professores={mergeProfessores(dados.professores, emailEntries)}
              config={escolaConfig}
              coresProf={dados.cores}
            />
            <GradeProfessorPanel
              key={`grade-${escolasState.ativaId}`}
              registros={registros}
              professores={mergeProfessores(dados.professores, emailEntries)}
              config={escolaConfig}
              coresProf={dados.cores}
            />
            <ProfessorsView
              registros={registros}
              professores={dados.professores}
              coresProf={dados.cores}
              emailEntries={emailEntries}
              materias={materias}
              controle={controle}
              feriados={feriados}
              dispatchConfig={dispatchConfig}
              canEdit={isEditUnlocked}
              onRequestUnlock={() => setPasswordModalOpen(true)}
              onUpdateEmailEntries={setEmailEntries}
              onRenameProfessor={handleRenameProfessor}
              onFilterProfessorInGrid={(prof) => {
                setSelProfessores([prof]);
                setActiveTab('grade');
              }}
              buscaExterna={buscaProfessorExterna}
              novoProfessorExterno={novoProfessorExterno}
            />
          </div>
        )}

        {activeTab === 'materias' && (
          <MateriasView
            materias={materias}
            registros={registros}
            emailEntries={emailEntries}
            canEdit={isEditUnlocked}
            onRequestUnlock={() => setPasswordModalOpen(true)}
            onUpdateMaterias={setMaterias}
            onRenameMateria={handleRenameMateria}
            buscaExterna={buscaMateriaExterna}
            novaMateriaExterna={novaMateriaExterna}
          />
        )}

        {activeTab === 'auditoria' && (
          <AuditoriaCadastrosPanel
            key={escolasState.ativaId}
            resultado={auditoriaCadastros}
            config={escolaConfig}
            nomeEscola={escolaTitulo(escolaConfig)}
            onAcao={handleAcaoAuditoria}
          />
        )}

        {activeTab === 'feriados' && (
          <HolidaysView
            key={escolasState.ativaId}
            feriados={feriados}
            compromissos={compromissos}
            config={escolaConfig}
            registros={registros}
            professores={mergeProfessores(dados.professores, emailEntries)}
            anoLetivo={escolaConfig.anoLetivo}
            canEdit={isEditUnlocked}
            onRequestUnlock={() => setPasswordModalOpen(true)}
            onAddFeriado={(dataBR, descricao, tipo) =>
              setFeriados((prev) => [
                ...prev,
                { id: `f-${Date.now()}`, dataBR, descricao, tipo },
              ])
            }
            onImportFeriados={(selecionados) =>
              setFeriados((prev) =>
                aplicarImportacaoFeriados(prev, selecionados)
              )
            }
            onRemoveFeriado={(id) =>
              setFeriados((prev) => prev.filter((f) => f.id !== id))
            }
            onRestoreDefaults={() => setFeriados(DEFAULT_FERIADOS)}
            onUpdateCompromissos={setCompromissos}
            onImprimirCalendario={(meses, ocultarDomingo) =>
              imprimirFolha({ tipo: 'calendario', meses, ocultarDomingo })
            }
          />
        )}

        {activeTab === 'workspace' && (
          <WorkspaceDispatchView
            user={user}
            hasToken={hasToken}
            isSigningIn={isSigningIn}
            authError={authError}
            onDismissAuthError={() => setAuthError(null)}
            onSignIn={handleSignIn}
            onSignInRedirect={handleSignInRedirect}
            onSignOut={handleSignOut}
            onFilterProfessorInGrid={(prof) => {
              setSelProfessores([prof]);
              setActiveTab('grade');
            }}
            onFilterSlotInGrid={(dia, horario) => {
              setSelDias([dia]);
              setSelHorarios([horario]);
              setSelTurmas(null);
              setSelProfessores(null);
              setSelSalas(null);
              setOnlyConflicts(false);
              setShowEspeciais(true);
              setActiveTab('grade');
            }}
            onEditConflictCell={(reg) => {
              setSelDias([reg.dia]);
              setSelHorarios([reg.horario]);
              setSelTurmas(null);
              setSelProfessores(null);
              setSelSalas(null);
              setOnlyConflicts(false);
              setShowEspeciais(true);
              setActiveTab('grade');
              setEditingCell({
                dia: reg.dia,
                horario: reg.horario,
                turma: reg.turma,
                registro: reg,
              });
            }}
            sheetsModalOpen={sheetsModalOpen}
            sheetsModalInitialTab={sheetsModalTab}
            onOpenSheetsModal={(tab = 'export') => {
              setSheetsModalTab(tab);
              setSheetsModalOpen(true);
            }}
            onCloseSheetsModal={() => setSheetsModalOpen(false)}
            registros={registros}
            professores={dados.professores}
            coresProf={dados.cores}
            emailEntries={emailEntries}
            feriados={feriados}
            controle={controle}
            dispatchConfig={dispatchConfig}
            escolaConfig={escolaConfig}
            canEdit={isEditUnlocked}
            isDark={isDark}
            onRequestUnlock={() => setPasswordModalOpen(true)}
            onUpdateDispatchConfig={setDispatchConfig}
            onMarkSent={handleMarkSent}
            onResetControle={() => setControle({})}
            onImportFromSheet={({
              registros: nextReg,
              emails: nextEmails,
              feriados: nextFeriados,
            }) => {
              if (nextReg || nextEmails || nextFeriados) {
                snapshotAtual('importar-planilha');
              }
              if (nextReg) {
                setRegistros(nextReg);
                // Spreadsheet may introduce new turmas/dias/horários:
                // add them to the school configuration (never remove).
                setEscolaConfig((prev) => {
                  const next = cloneEscolaConfig(prev);
                  const addTurma = (nome: string) => {
                    if (
                      nome &&
                      !next.turmas.some(
                        (t) => normalizar(t.nome) === normalizar(nome)
                      )
                    ) {
                      next.turmas.push({
                        id: `turma-${normalizar(nome).toLowerCase()}-${next.turmas.length + 1}`,
                        nome,
                      });
                    }
                  };
                  const addDia = (nome: string) => {
                    if (
                      nome &&
                      !next.dias.some(
                        (d) => normalizar(d.nome) === normalizar(nome)
                      )
                    ) {
                      const known = DEFAULT_ESCOLA_CONFIG.dias.find(
                        (d) => normalizar(d.nome) === normalizar(nome)
                      );
                      next.dias.push(
                        known
                          ? { ...known }
                          : {
                              id: `dia-${next.dias.length + 1}`,
                              nome,
                              label: nome,
                              diaNum: Math.min(6, next.dias.length + 1),
                            }
                      );
                    }
                  };
                  const addHorario = (rotulo: string) => {
                    if (
                      rotulo &&
                      !next.horarios.some(
                        (h) => normalizar(h.rotulo) === normalizar(rotulo)
                      )
                    ) {
                      const known = DEFAULT_ESCOLA_CONFIG.horarios.find(
                        (h) => normalizar(h.rotulo) === normalizar(rotulo)
                      );
                      next.horarios.push(
                        known
                          ? { ...known }
                          : {
                              id: `horario-${next.horarios.length + 1}`,
                              rotulo,
                              inicio: '07:00',
                              fim: '07:50',
                            }
                      );
                    }
                  };
                  nextReg.forEach((r) => {
                    addTurma(r.turma.trim());
                    addDia(r.dia.trim());
                    addHorario(r.horario.trim());
                  });
                  const clean = sanitizeEscolaConfig(next);
                  setActiveEscolaConfig(clean);
                  return clean;
                });
                limparFiltros();
              }
              if (nextEmails) setEmailEntries(nextEmails);
              if (nextFeriados) setFeriados(nextFeriados);
            }}
          />
        )}
        {activeTab === 'gerador' && (
          <GeradorView
            key={escolasState.ativaId}
            config={escolaConfig}
            registros={registros}
            materias={materias}
            professores={mergeProfessores(dados.professores, emailEntries)}
            indisponibilidades={indisponibilidades}
            onChangeIndisponibilidades={setIndisponibilidades}
            cargaAlvo={cargaAlvo}
            onChangeCargaAlvo={setCargaAlvo}
            canEdit={isEditUnlocked}
            onRequestUnlock={() => setPasswordModalOpen(true)}
            onApply={(nextRegistros) => {
              snapshotAtual('gerador');
              setRegistros(nextRegistros);
              limparFiltros();
            }}
          />
        )}
        {activeTab === 'escola' && (
          <SchoolSettingsView
            key={escolasState.ativaId}
            config={escolaConfig}
            registros={registros}
            emailEntries={emailEntries}
            materias={materias}
            indisponibilidades={indisponibilidades}
            cargaAlvo={cargaAlvo}
            feriados={feriados}
            compromissos={compromissos}
            controle={controle}
            dispatchConfig={dispatchConfig}
            escolas={escolasState.escolas}
            ativaId={escolasState.ativaId}
            canEdit={isEditUnlocked}
            onRequestUnlock={() => setPasswordModalOpen(true)}
            onApply={handleApplyEscola}
            onSwitchEscola={handleSwitchEscola}
            onCreateEscola={handleCreateEscola}
            onDuplicateEscola={handleDuplicateEscola}
            onRenameEscola={handleRenameEscola}
            onDeleteEscola={handleDeleteEscola}
            onImportEscolas={handleImportEscolas}
            autoRenameEscolaId={autoRenameEscolaId}
            onAutoRenameConsumed={() => setAutoRenameEscolaId(null)}
            onRegisterDraftFlush={(flush) => {
              escolaDraftFlushRef.current = flush;
            }}
            historicoSnapshots={historico}
            desfazerSnapshot={desfazerSnapshot}
            historicoAviso={historicoAviso}
            onManualSnapshot={handleManualSnapshot}
            onRestoreSnapshot={handleRestoreSnapshot}
            onUndoHistorico={handleUndoHistorico}
            onDeleteSnapshot={handleDeleteSnapshot}
          />
        )}
        {activeTab === 'sobre' && <SobreView />}
      </main>

      <CellEditModal
        cell={editingCell}
        allRegistros={registros}
        canEdit={isEditUnlocked}
        hasToken={hasToken}
        isSigningIn={isSigningIn}
        dispatchConfig={dispatchConfig}
        feriados={feriados}
        coresProf={dados.cores}
        materias={materias}
        professoresCadastro={emailEntries.map((entry) => entry.nome)}
        onRequestUnlock={() => setPasswordModalOpen(true)}
        onRequestSignIn={handleSignIn}
        onSave={handleSaveCell}
        onClose={() => setEditingCell(null)}
      />

      <ExportarPdfModal
        open={exportarPdfOpen}
        turmas={dados.turmas}
        professores={professoresPdfGrade({
          registros,
          config: escolaConfig,
          modo: 'professor',
          professores: mergeProfessores(dados.professores, emailEntries),
        })}
        registrosFiltrados={filteredResult.filtrado.length}
        onClose={() => setExportarPdfOpen(false)}
        onExportar={handleExportPDF}
      />

      <PasswordModal
        open={passwordModalOpen}
        onUnlock={() => setIsEditUnlocked(true)}
        onClose={() => setPasswordModalOpen(false)}
      />

      <ConfirmModal
        open={confirmRestoreSchedule}
        title="Restaurar grade original da EMPMC 2026?"
        description="Todas as alterações manuais feitas nas células da grade serão substituídas pelos dados originais do script. A versão atual é guardada no histórico (aba Escola) antes de restaurar."
        confirmLabel="Restaurar Grade"
        variant="danger"
        onConfirm={() => {
          snapshotAtual('restaurar-grade-original');
          const clean = cloneEscolaConfig(DEFAULT_ESCOLA_CONFIG);
          setActiveEscolaConfig(clean);
          setEscolaConfig(clean);
          setRegistros(getDefaultRegistros());
          limparFiltros();
          setConfirmRestoreSchedule(false);
        }}
        onCancel={() => setConfirmRestoreSchedule(false)}
      />

      {analiseTrocaPendente && (
        <ConfirmModal
          open
          title={
            analiseTrocaPendente.tipo === 'troca'
              ? 'Confirmar troca de aulas?'
              : 'Confirmar movimentação de aula?'
          }
          description={
            analiseTrocaPendente.conflitosNovos.length > 0
              ? 'Atenção: esta troca cria conflito novo na grade (detalhes abaixo). Você pode confirmar mesmo assim — o alerta de conflitos vai sinalizar.'
              : 'Confira a prévia abaixo. Nada muda até você confirmar.'
          }
          details={[
            `${descreverCelula(analiseTrocaPendente.origem, analiseTrocaPendente.registroOrigem)}  →  vai para ${descreverCelula(analiseTrocaPendente.destino)}`,
            ...(analiseTrocaPendente.registroDestino
              ? [
                  `${descreverCelula(analiseTrocaPendente.destino, analiseTrocaPendente.registroDestino)}  →  vai para ${descreverCelula(analiseTrocaPendente.origem)}`,
                ]
              : ['O horário de origem fica livre.']),
            ...(analiseTrocaPendente.origemFixo
              ? [
                  '⚠ A origem é bloco fixo/coletivo — no Gerador esses blocos ficam onde estão.',
                ]
              : []),
            ...(analiseTrocaPendente.destinoFixo
              ? [
                  '⚠ O destino é bloco fixo/coletivo — no Gerador esses blocos ficam onde estão.',
                ]
              : []),
            'A versão atual da grade é guardada no histórico (aba Escola) antes da troca, para desfazer depois.',
            ...analiseTrocaPendente.conflitosNovos.map(
              (c) => `⚠ Cria conflito: ${descreverConflito(c)}`
            ),
            ...analiseTrocaPendente.conflitosResolvidos.map(
              (c) => `✓ Resolve conflito: ${descreverConflito(c)}`
            ),
            ...(analiseTrocaPendente.conflitosNovos.length === 0 &&
            analiseTrocaPendente.conflitosResolvidos.length === 0
              ? ['Sem mudança nos conflitos da grade.']
              : []),
          ]}
          confirmLabel={
            analiseTrocaPendente.conflitosNovos.length > 0
              ? 'Trocar mesmo assim'
              : analiseTrocaPendente.tipo === 'troca'
                ? 'Confirmar troca'
                : 'Mover aula'
          }
          variant={
            analiseTrocaPendente.conflitosNovos.length > 0 ? 'danger' : 'primary'
          }
          onConfirm={() => {
            snapshotAtual('troca');
            setRegistros(analiseTrocaPendente.registrosResultantes);
            setTrocaPendente(null);
            setTrocaOrigem(null);
          }}
          onCancel={() => setTrocaPendente(null)}
        />
      )}

      <ProfessorWorkloadModal
        professor={gradeSummaryProf}
        registros={registros}
        corProf={gradeSummaryProf ? dados.cores[gradeSummaryProf] : undefined}
        limiteAulas={dispatchConfig.limiteAulasSemanais ?? 15}
        onClose={() => setGradeSummaryProf(null)}
      />

      <IOSInstallModal
        open={pwa.iosGuideOpen}
        onClose={() => pwa.setIosGuideOpen(false)}
      />
    </div>

    {/* Folha de impressão dedicada: oculta na tela, uma página A4
        preenchida por folha (grade inteira ou um mês do calendário). */}
    {impressao?.tipo === 'grade' && (
      <ImpressaoGrade
        titulo={horarioEscolarTitulo(escolaConfig)}
        nomeEscola={escolaTitulo(escolaConfig)}
        dataImpressao={new Date().toLocaleDateString('pt-BR')}
        registros={filteredResult.filtrado}
        turmas={filteredResult.turmasVisiveis}
        dias={filteredResult.diasUsados}
        horarios={filteredResult.horariosUsados}
        coresProf={dados.cores}
      />
    )}
    {impressao?.tipo === 'calendario' && (
      <ImpressaoCalendario
        nomeEscola={escolaTitulo(escolaConfig)}
        dataImpressao={new Date().toLocaleDateString('pt-BR')}
        meses={impressao.meses}
        feriados={feriados}
        compromissos={compromissos}
        ocultarDomingo={impressao.ocultarDomingo}
      />
    )}
    </>
  );
}
