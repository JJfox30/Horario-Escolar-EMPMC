import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  Copy,
  FileUp,
  Download,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  School,
  Trash2,
  Upload,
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
  FeriadoItem,
  IndisponibilidadeProfessor,
  RegistroAula,
} from '../types/schedule';
import {
  cloneEscolaConfig,
  DEFAULT_ESCOLA_CONFIG,
  sanitizeEscolaConfig,
  validateEscolaConfig,
} from '../utils/escolaConfig';
import { normalizar } from '../utils/scheduleParser';
import {
  ImportPreview,
  ImportPreviewCell,
  parsePositionedSchedule,
  previewCellsToRegistros,
} from '../utils/horarioImportParser';
import {
  buildBackupPayload,
  createDefaultEscolaSalva,
  EscolaPacote,
  parseBackupEscolas,
} from '../utils/escolasStore';
import {
  buscarCidades,
  CidadeEncontrada,
  CLIMA_LOCAL_PADRAO,
} from '../utils/climaOpenMeteo';
import { ConfirmModal } from './ConfirmModal';
import { HistoricoPanel } from './HistoricoPanel';
import { MotivoSnapshot, SnapshotEscola } from '../utils/backupHistorico';

export interface EscolaApplyPayload {
  config: EscolaConfig;
  registros: RegistroAula[];
  emails?: EmailEntry[];
  materias?: MateriaEntry[];
  indisponibilidades?: IndisponibilidadeProfessor[];
  cargaAlvo?: CargaAlvoEntry[];
  feriados?: FeriadoItem[];
  dispatchConfig?: DispatchConfig;
  limparControle?: boolean;
  /** Ação em lote: o App guarda a versão atual no histórico antes. */
  motivoSnapshot?: MotivoSnapshot;
}

interface SchoolSettingsViewProps {
  config: EscolaConfig;
  registros: RegistroAula[];
  emailEntries: EmailEntry[];
  materias: MateriaEntry[];
  indisponibilidades: IndisponibilidadeProfessor[];
  cargaAlvo: CargaAlvoEntry[];
  feriados: FeriadoItem[];
  compromissos: CompromissoItem[];
  controle: Record<string, ControleRegistro>;
  dispatchConfig: DispatchConfig;
  escolas: EscolaSalva[];
  ativaId: string;
  canEdit: boolean;
  onRequestUnlock: () => void;
  onApply: (payload: EscolaApplyPayload) => void;
  onSwitchEscola: (id: string, override?: EscolaApplyPayload) => void;
  onCreateEscola: (pacote: EscolaPacote, override?: EscolaApplyPayload) => void;
  onDuplicateEscola: (id: string, override?: EscolaApplyPayload) => void;
  onRenameEscola: (id: string, nomeEscola: string, anoLetivo: number) => void;
  onDeleteEscola: (id: string, override?: EscolaApplyPayload) => void;
  onImportEscolas: (novas: EscolaSalva[], override?: EscolaApplyPayload) => void;
  autoRenameEscolaId: string | null;
  onAutoRenameConsumed: () => void;
  onRegisterDraftFlush: (
    flush: (() => { ok: boolean; payload?: EscolaApplyPayload }) | null
  ) => void;
  historicoSnapshots: SnapshotEscola[];
  desfazerSnapshot: SnapshotEscola | null;
  historicoAviso: string | null;
  onManualSnapshot: () => void;
  onRestoreSnapshot: (snapshotId: string) => void;
  onUndoHistorico: () => void;
  onDeleteSnapshot: (snapshotId: string) => void;
}

const DIAS_SEMANA = [
  { diaNum: 1, nome: 'Segunda-feira', label: 'Segunda' },
  { diaNum: 2, nome: 'terça-feira', label: 'Terça' },
  { diaNum: 3, nome: 'quarta-feira', label: 'Quarta' },
  { diaNum: 4, nome: 'quinta-feira', label: 'Quinta' },
  { diaNum: 5, nome: 'sexta-feira', label: 'Sexta' },
  { diaNum: 6, nome: 'sábado', label: 'Sábado' },
  { diaNum: 0, nome: 'domingo', label: 'Domingo' },
];

const inputClass =
  'w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600 disabled:bg-slate-50 dark:disabled:bg-slate-950 disabled:text-slate-400';
const smallButtonClass =
  'inline-flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0';

function newId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function move<T>(items: T[], index: number, delta: number): T[] {
  const next = [...items];
  const target = index + delta;
  if (target < 0 || target >= next.length) return items;
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item);
  return next;
}

export const SchoolSettingsView: React.FC<SchoolSettingsViewProps> = ({
  config,
  registros,
  emailEntries,
  materias,
  indisponibilidades,
  cargaAlvo,
  feriados,
  compromissos,
  controle,
  dispatchConfig,
  escolas,
  ativaId,
  canEdit,
  onRequestUnlock,
  onApply,
  onSwitchEscola,
  onCreateEscola,
  onDuplicateEscola,
  onRenameEscola,
  onDeleteEscola,
  onImportEscolas,
  autoRenameEscolaId,
  onAutoRenameConsumed,
  onRegisterDraftFlush,
  historicoSnapshots,
  desfazerSnapshot,
  historicoAviso,
  onManualSnapshot,
  onRestoreSnapshot,
  onUndoHistorico,
  onDeleteSnapshot,
}) => {
  const [draft, setDraft] = useState<EscolaConfig>(() => cloneEscolaConfig(config));
  const [message, setMessage] = useState<{ type: 'ok' | 'erro'; text: string } | null>(null);
  const [schoolMessage, setSchoolMessage] = useState<{
    type: 'ok' | 'erro';
    text: string;
  } | null>(null);
  const [pendingRenameId, setPendingRenameId] = useState<string | null>(null);
  const [pendingSave, setPendingSave] = useState<{
    config: EscolaConfig;
    registros: RegistroAula[];
    details: string[];
    afterApply?: (payload: EscolaApplyPayload) => void;
  } | null>(null);
  const [pendingImport, setPendingImport] = useState<EscolaSalva[] | null>(null);
  const [pendingDelete, setPendingDelete] = useState<EscolaSalva | null>(null);
  const [editingSchool, setEditingSchool] = useState<{
    id: string;
    nomeEscola: string;
    anoLetivo: number;
  } | null>(null);
  const [manterProfessores, setManterProfessores] = useState(true);
  const [manterMaterias, setManterMaterias] = useState(true);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(null);
  const [importCells, setImportCells] = useState<ImportPreviewCell[]>([]);
  const [importSourceName, setImportSourceName] = useState('');
  const [importApplyMode, setImportApplyMode] = useState<'substituir' | 'nova'>(
    'nova'
  );
  const [importNewName, setImportNewName] = useState('Horário importado');
  const [importNewYear, setImportNewYear] = useState(config.anoLetivo);
  const [confirmApplyImport, setConfirmApplyImport] = useState(false);
  const [climaBusca, setClimaBusca] = useState('');
  const [climaResultados, setClimaResultados] = useState<CidadeEncontrada[]>([]);
  const [climaStatus, setClimaStatus] = useState<string | null>(null);
  const [climaBuscando, setClimaBuscando] = useState(false);
  const importFileRef = useRef<HTMLInputElement>(null);
  const importCameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(cloneEscolaConfig(config));
  }, [config]);

  useEffect(() => {
    if (!autoRenameEscolaId) return;
    const copia = escolas.find((e) => e.id === autoRenameEscolaId);
    if (copia) {
      setEditingSchool({
        id: copia.id,
        nomeEscola: copia.config.nomeEscola,
        anoLetivo: copia.config.anoLetivo,
      });
      setSchoolMessage({
        type: 'ok',
        text: 'Escola duplicada e ativada. Renomeie a cópia agora, ex.: EMPMC 2027 ou EMTC, e ajuste turmas e professores nela sem mexer na original.',
      });
    }
    onAutoRenameConsumed();
    // Só na chegada da cópia; escolas muda a cada sincronização.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRenameEscolaId]);

  // Renomear tocado com a edição bloqueada: pede a senha e, assim que a
  // edição é ativada, abre o campo da escola escolhida sem novo toque.
  useEffect(() => {
    if (!canEdit || !pendingRenameId) return;
    const escola = escolas.find((e) => e.id === pendingRenameId);
    setPendingRenameId(null);
    if (!escola) return;
    setEditingSchool({
      id: escola.id,
      nomeEscola: escola.config.nomeEscola,
      anoLetivo: escola.config.anoLetivo,
    });
    setSchoolMessage({
      type: 'ok',
      text: 'Edição ativada. Altere o nome e o ano e toque em Salvar.',
    });
  }, [canEdit, pendingRenameId, escolas]);

  const counts = useMemo(() => {
    const byTurma = new Map<string, number>();
    const byDia = new Map<string, number>();
    const byHorario = new Map<string, number>();
    registros.forEach((r) => {
      byTurma.set(normalizar(r.turma), (byTurma.get(normalizar(r.turma)) || 0) + 1);
      byDia.set(normalizar(r.dia), (byDia.get(normalizar(r.dia)) || 0) + 1);
      byHorario.set(normalizar(r.horario), (byHorario.get(normalizar(r.horario)) || 0) + 1);
    });
    return { byTurma, byDia, byHorario };
  }, [registros]);

  const buildSavePayload = ():
    | { payload: EscolaApplyPayload; details: string[] }
    | { error: string } => {
    const clean = sanitizeEscolaConfig({
      ...draft,
      nomeEscola: draft.nomeEscola.trim(),
      turmas: draft.turmas.map((t) => ({ ...t, nome: t.nome.trim() })),
      dias: draft.dias.map((d) => ({
        ...d,
        nome: d.nome.trim(),
        label: d.label.trim() || d.nome.trim(),
      })),
      horarios: draft.horarios.map((h) => ({ ...h, rotulo: h.rotulo.trim() })),
    });
    const error = validateEscolaConfig(clean);
    if (error) return { error };

    const turmaMap = new Map<string, string>();
    config.turmas.forEach((old) => {
      const next = clean.turmas.find((t) => t.id === old.id);
      if (next) turmaMap.set(normalizar(old.nome), next.nome);
    });
    const diaMap = new Map<string, string>();
    config.dias.forEach((old) => {
      const next = clean.dias.find((d) => d.id === old.id);
      if (next) diaMap.set(normalizar(old.nome), next.nome);
    });
    const horarioMap = new Map<string, string>();
    config.horarios.forEach((old) => {
      const next = clean.horarios.find((h) => h.id === old.id);
      if (next) horarioMap.set(normalizar(old.rotulo), next.rotulo);
    });

    const removedTurmas = config.turmas.filter(
      (old) => !clean.turmas.some((t) => t.id === old.id)
    );
    const removedDias = config.dias.filter(
      (old) => !clean.dias.some((d) => d.id === old.id)
    );
    const removedHorarios = config.horarios.filter(
      (old) => !clean.horarios.some((h) => h.id === old.id)
    );

    const nextRegistros: RegistroAula[] = [];
    let removedCount = 0;
    registros.forEach((r) => {
      const turma = turmaMap.get(normalizar(r.turma));
      const dia = diaMap.get(normalizar(r.dia));
      const horario = horarioMap.get(normalizar(r.horario));
      const wasRemoved =
        removedTurmas.some((t) => normalizar(t.nome) === normalizar(r.turma)) ||
        removedDias.some((d) => normalizar(d.nome) === normalizar(r.dia)) ||
        removedHorarios.some((h) => normalizar(h.rotulo) === normalizar(r.horario));
      if (wasRemoved) {
        removedCount += 1;
        return;
      }
      nextRegistros.push({
        ...r,
        turma: turma || r.turma,
        dia: dia || r.dia,
        horario: horario || r.horario,
      });
    });

    const details: string[] = [];
    removedTurmas.forEach((t) =>
      details.push(
        `Turma ${t.nome}: ${counts.byTurma.get(normalizar(t.nome)) || 0} aula(s) serão removidas.`
      )
    );
    removedDias.forEach((d) =>
      details.push(
        `Dia ${d.label}: ${counts.byDia.get(normalizar(d.nome)) || 0} aula(s) serão removidas.`
      )
    );
    removedHorarios.forEach((h) =>
      details.push(
        `Horário ${h.rotulo}: ${counts.byHorario.get(normalizar(h.rotulo)) || 0} aula(s) serão removidas.`
      )
    );
    if (removedCount > 0) {
      details.push(`Total afetado: ${removedCount} registro(s) de aula.`);
    }
    return { payload: { config: clean, registros: nextRegistros }, details };
  };

  const draftDirty = JSON.stringify(draft) !== JSON.stringify(config);

  /**
   * Salva o rascunho pendente antes de trocar/criar/duplicar/importar.
   * Retorna o payload aplicado para o App sincronizar a escola atual sem
   * depender de estado ainda não propagado. Se houver remoção de itens com
   * aulas, abre a confirmação e só continua depois dela (afterApply).
   */
  const flushDraft = (
    afterApply?: (payload: EscolaApplyPayload) => void
  ): { ok: boolean; payload?: EscolaApplyPayload } => {
    if (!draftDirty) return { ok: true };
    if (!canEdit) return { ok: true };
    const built = buildSavePayload();
    if ('error' in built) {
      setMessage({ type: 'erro', text: built.error });
      return { ok: false };
    }
    if (built.details.length > 0) {
      setPendingSave({
        config: built.payload.config,
        registros: built.payload.registros,
        details: built.details,
        afterApply,
      });
      return { ok: false };
    }
    onApply(built.payload);
    return { ok: true, payload: built.payload };
  };

  useEffect(() => {
    onRegisterDraftFlush(() => flushDraft());
    return () => onRegisterDraftFlush(null);
    // flushDraft lê o rascunho atual a cada registro.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, config, registros, canEdit]);

  const prepareSave = () => {
    if (!canEdit) {
      onRequestUnlock();
      return;
    }
    const built = buildSavePayload();
    if ('error' in built) {
      setMessage({ type: 'erro', text: built.error });
      return;
    }
    if (built.details.length > 0) {
      setPendingSave({
        config: built.payload.config,
        registros: built.payload.registros,
        details: built.details,
      });
      return;
    }
    onApply(built.payload);
    setMessage({ type: 'ok', text: 'Configurações da escola salvas.' });
  };

  const requireEdit = (): boolean => {
    if (canEdit) return true;
    onRequestUnlock();
    return false;
  };

  const startRename = (escola: EscolaSalva) => {
    if (!canEdit) {
      setPendingRenameId(escola.id);
      setSchoolMessage({
        type: 'ok',
        text: 'Ative a edição para renomear. Depois da senha, o campo de nome abre automaticamente.',
      });
      onRequestUnlock();
      return;
    }
    setSchoolMessage(null);
    setEditingSchool({
      id: escola.id,
      nomeEscola: escola.config.nomeEscola,
      anoLetivo: escola.config.anoLetivo,
    });
  };

  const saveEditingSchool = () => {
    if (!editingSchool) return;
    const nomeEscola = editingSchool.nomeEscola.trim();
    if (!nomeEscola) {
      setSchoolMessage({ type: 'erro', text: 'Informe o nome da escola.' });
      return;
    }
    if (
      !Number.isInteger(editingSchool.anoLetivo) ||
      editingSchool.anoLetivo < 2000 ||
      editingSchool.anoLetivo > 2100
    ) {
      setSchoolMessage({
        type: 'erro',
        text: 'Informe um ano letivo válido, entre 2000 e 2100.',
      });
      return;
    }
    onRenameEscola(editingSchool.id, nomeEscola, editingSchool.anoLetivo);
    if (editingSchool.id === ativaId) {
      setDraft((prev) => ({
        ...prev,
        nomeEscola,
        anoLetivo: editingSchool.anoLetivo,
      }));
    }
    setEditingSchool(null);
    setSchoolMessage({
      type: 'ok',
      text: `Escola renomeada para ${nomeEscola} ${editingSchool.anoLetivo}.`,
    });
  };

  const attemptSwitch = (id: string) => {
    if (id === ativaId) return;
    const flush = flushDraft((payload) => onSwitchEscola(id, payload));
    if (flush.ok) onSwitchEscola(id, flush.payload);
  };

  const attemptCreate = (pacote: EscolaPacote): boolean => {
    if (!requireEdit()) return false;
    const flush = flushDraft((payload) => onCreateEscola(pacote, payload));
    if (!flush.ok) return false;
    onCreateEscola(pacote, flush.payload);
    return true;
  };

  const attemptDuplicate = (id: string) => {
    if (!requireEdit()) return;
    const flush = flushDraft((payload) => onDuplicateEscola(id, payload));
    if (flush.ok) onDuplicateEscola(id, flush.payload);
  };

  const createEmptySchool = () => {
    if (!requireEdit()) return;
    const built = buildSavePayload();
    if ('error' in built) {
      setSchoolMessage({ type: 'erro', text: built.error });
      return;
    }
    const created = attemptCreate({
      config: built.payload.config,
      registros: [],
      emails: manterProfessores ? emailEntries : [],
      materias: manterMaterias ? materias : [],
      feriados,
      compromissos: [],
      controle: {},
      dispatchConfig,
    });
    if (created) {
      setSchoolMessage({
        type: 'ok',
        text: 'Nova escola criada com grade vazia e ativada. A anterior continua salva na lista.',
      });
    }
  };

  const createDefaultSchool = () => {
    if (!requireEdit()) return;
    const padrao = createDefaultEscolaSalva();
    const created = attemptCreate({
      config: padrao.config,
      registros: padrao.registros,
      emails: padrao.emails,
      materias: padrao.materias,
      feriados: padrao.feriados,
      compromissos: [],
      controle: {},
      dispatchConfig: padrao.dispatchConfig,
    });
    if (created) {
      setSchoolMessage({
        type: 'ok',
        text: 'Padrão EMPMC 2026 adicionado como nova escola e ativado.',
      });
    }
  };

  const handleImportScheduleFile = async (file: File) => {
    if (!requireEdit()) return;
    setImportStatus('Preparando a leitura do arquivo…');
    setImportPreview(null);
    setImportCells([]);
    try {
      const { extractScheduleText } = await import('../utils/horarioImport');
      const items = await extractScheduleText(file, setImportStatus);
      const preview = parsePositionedSchedule(items, config);
      setImportPreview(preview);
      setImportCells(preview.cells);
      setImportSourceName(file.name);
      setImportNewName('Horário importado');
      setImportNewYear(config.anoLetivo);
      setImportStatus(null);
      setMessage({
        type: preview.reconhecidas ? 'ok' : 'erro',
        text: preview.reconhecidas
          ? `Prévia pronta: ${preview.reconhecidas} de ${preview.total} células com aula reconhecida. Confira e corrija antes de aplicar.`
          : 'Nenhuma aula foi reconhecida neste arquivo. Veja os avisos da prévia.',
      });
    } catch (err) {
      setImportStatus(null);
      setMessage({
        type: 'erro',
        text:
          err instanceof Error
            ? err.message
            : 'Não foi possível ler este arquivo.',
      });
    }
  };

  const updateImportCell = (
    dia: string,
    horario: string,
    turma: string,
    texto: string
  ) => {
    setImportCells((prev) =>
      prev.map((cell) =>
        cell.dia === dia && cell.horario === horario && cell.turma === turma
          ? { ...cell, texto, confianca: texto.trim() ? 'alta' : 'vazia' }
          : cell
      )
    );
  };

  const applyImportPreview = () => {
    const importados = previewCellsToRegistros(importCells);
    if (!importados.length) {
      setMessage({
        type: 'erro',
        text: 'A prévia não tem nenhuma aula para aplicar.',
      });
      return;
    }
    if (importApplyMode === 'nova') {
      if (!importNewName.trim()) {
        setMessage({ type: 'erro', text: 'Informe o nome da nova escola.' });
        return;
      }
      attemptCreate({
        config: {
          ...config,
          nomeEscola: importNewName.trim(),
          anoLetivo: importNewYear,
        },
        registros: importados,
        emails: emailEntries,
        materias,
        feriados,
        compromissos: [],
        controle: {},
        dispatchConfig,
      });
      return;
    }
    const flush = flushDraft((payload) =>
      onApply({
        config: payload.config,
        registros: importados,
        limparControle: true,
        motivoSnapshot: 'importar-horario',
      })
    );
    if (flush.ok) {
      onApply({
        config: flush.payload?.config || config,
        registros: importados,
        limparControle: true,
        motivoSnapshot: 'importar-horario',
      });
    }
    setImportPreview(null);
    setImportCells([]);
    setMessage({
      type: 'ok',
      text: `Horário importado aplicado: ${importados.length} aula(s) na grade de ${config.nomeEscola} ${config.anoLetivo}.`,
    });
  };

  const exportBackup = () => {
    const ativa =
      escolas.find((e) => e.id === ativaId) ||
      ({
        id: ativaId,
        config,
        registros,
        emails: emailEntries,
        materias,
        indisponibilidades,
        cargaAlvo,
        feriados,
        compromissos,
        controle,
        dispatchConfig,
        atualizadoEm: new Date().toISOString(),
      } satisfies EscolaSalva);
    // Exporta o estado atual da tela, não uma cópia atrasada da lista.
    const payload = buildBackupPayload({
      ...ativa,
      config,
      registros,
      emails: emailEntries,
      materias,
      indisponibilidades,
      cargaAlvo,
      feriados,
      compromissos,
      controle,
      dispatchConfig,
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `horario-escolar-${config.nomeEscola
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')}-${config.anoLetivo}-backup.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importBackup = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      const novas = parseBackupEscolas(parsed);
      novas.forEach((nova) => {
        const error = validateEscolaConfig(nova.config);
        if (error) throw new Error(error);
      });
      setPendingImport(novas);
    } catch (err) {
      setMessage({
        type: 'erro',
        text: err instanceof Error ? err.message : 'Não foi possível ler o backup.',
      });
    }
  };

  return (
    <div className="space-y-5">
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5 space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Escolas salvas
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Cada escola guarda grade, e-mails, feriados e envios próprios.
            Toque em Usar para alternar sem perder nada; alterações da escola
            ativa são salvas automaticamente.
          </p>
          {!canEdit && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              A edição está bloqueada. Toque em Renomear ou Duplicar para
              ativar a edição; depois da senha, a ação continua.
            </p>
          )}
        </div>

        {schoolMessage && (
          <div
            role="status"
            className={`px-3.5 py-2.5 rounded-md border text-sm ${
              schoolMessage.type === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800 text-red-800 dark:text-red-300'
            }`}
          >
            {schoolMessage.text}
          </div>
        )}

        <div className="space-y-2">
          {escolas.map((escola) => {
            const isActive = escola.id === ativaId;
            const isEditing = editingSchool?.id === escola.id;
            return (
              <div
                key={escola.id}
                className={`border rounded-lg p-3 space-y-2 ${
                  isActive
                    ? 'border-blue-300 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-950/30'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {escola.config.nomeEscola} {escola.config.anoLetivo}
                      </span>
                      {isActive && (
                        <span className="px-2 py-0.5 text-[11px] font-semibold text-blue-800 dark:text-blue-200 bg-blue-100 dark:bg-blue-900 rounded-full">
                          Ativa
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {escola.registros.length} aula(s) ·{' '}
                      {escola.config.turmas.length} turma(s) ·{' '}
                      {escola.emails.length} professor(es) cadastrado(s) · {escola.materias.length} matéria(s)
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={isActive}
                      onClick={() => attemptSwitch(escola.id)}
                      className={smallButtonClass}
                    >
                      <Check className="w-3.5 h-3.5" /> Usar
                    </button>
                    <button
                      type="button"
                      onClick={() => attemptDuplicate(escola.id)}
                      className="inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 border border-blue-600 rounded-md hover:bg-blue-700 cursor-pointer shrink-0"
                      title={
                        canEdit
                          ? 'Duplicar esta escola e renomear a cópia'
                          : 'Ativar a edição para duplicar esta escola'
                      }
                    >
                      <Copy className="w-3.5 h-3.5" /> Duplicar
                    </button>
                    <button
                      type="button"
                      onClick={() => startRename(escola)}
                      className={smallButtonClass}
                      title={
                        canEdit
                          ? 'Renomear esta escola'
                          : 'Ativar a edição para renomear esta escola'
                      }
                      aria-label={
                        canEdit
                          ? `Renomear ${escola.config.nomeEscola} ${escola.config.anoLetivo}`
                          : `Ativar a edição para renomear ${escola.config.nomeEscola} ${escola.config.anoLetivo}`
                      }
                    >
                      {canEdit ? (
                        <Pencil className="w-3.5 h-3.5" />
                      ) : (
                        <Lock className="w-3.5 h-3.5" />
                      )}{' '}
                      Renomear
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (requireEdit()) setPendingDelete(escola);
                      }}
                      className={smallButtonClass}
                      title={
                        canEdit
                          ? 'Excluir esta escola'
                          : 'Ativar a edição para excluir esta escola'
                      }
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Excluir
                    </button>
                  </div>
                </div>

                {isEditing && editingSchool && (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <input
                      className={`${inputClass} min-w-0 flex-1`}
                      value={editingSchool.nomeEscola}
                      autoFocus
                      onFocus={(e) => e.target.select()}
                      aria-label="Novo nome da escola"
                      placeholder="Nome da escola"
                      onChange={(e) =>
                        setEditingSchool({
                          ...editingSchool,
                          nomeEscola: e.target.value,
                        })
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') saveEditingSchool();
                        if (e.key === 'Escape') setEditingSchool(null);
                      }}
                    />
                    <div className="flex items-center gap-1.5">
                      <input
                        className={`${inputClass} w-28 shrink-0`}
                        type="number"
                        inputMode="numeric"
                        min={2000}
                        max={2100}
                        value={editingSchool.anoLetivo}
                        aria-label="Novo ano letivo"
                        onChange={(e) =>
                          setEditingSchool({
                            ...editingSchool,
                            anoLetivo: Number(e.target.value),
                          })
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') saveEditingSchool();
                          if (e.key === 'Escape') setEditingSchool(null);
                        }}
                      />
                      <button
                        type="button"
                        className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-blue-600 border border-blue-600 rounded-md hover:bg-blue-700 cursor-pointer shrink-0"
                        onClick={saveEditingSchool}
                      >
                        <Check className="w-3.5 h-3.5" /> Salvar
                      </button>
                      <button
                        type="button"
                        className={`${smallButtonClass} py-2`}
                        onClick={() => setEditingSchool(null)}
                      >
                        <X className="w-3.5 h-3.5" /> Cancelar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
          <h3 className="font-semibold text-slate-900 dark:text-slate-100">
            Criar outra escola
          </h3>
          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={manterProfessores}
              disabled={!canEdit}
              onChange={(e) => setManterProfessores(e.target.checked)}
              className="w-4 h-4"
            />
            Manter cadastro/e-mails dos professores na escola vazia
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={manterMaterias}
              disabled={!canEdit}
              onChange={(e) => setManterMaterias(e.target.checked)}
              className="w-4 h-4"
            />
            Manter cadastro de matérias na escola vazia
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={createEmptySchool}
              className={smallButtonClass}
            >
              <Plus className="w-3.5 h-3.5" /> Nova escola vazia
            </button>
            <button
              type="button"
              onClick={createDefaultSchool}
              className={smallButtonClass}
            >
              <RotateCcw className="w-3.5 h-3.5" /> Nova a partir do padrão EMPMC
            </button>
            <button
              type="button"
              onClick={() => attemptDuplicate(ativaId)}
              className="inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 border border-blue-600 rounded-md hover:bg-blue-700 cursor-pointer shrink-0"
            >
              <Copy className="w-3.5 h-3.5" /> Duplicar escola atual
            </button>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            O caminho mais fácil para virar o ano ou montar outra escola:
            duplique a atual e renomeie a cópia na hora, ex.: EMPMC 2027 ou
            EMTC. A cópia leva grade, turmas, e-mails e feriados e nasce
            independente, editar nela não mexe na original. A escola vazia
            usa nome, ano, turmas, dias e horários configurados abaixo.
          </p>
        </div>
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5 space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Importar horário pronto
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Envie um PDF, uma imagem da galeria ou uma foto da câmera. A
            leitura acontece no seu navegador, sem enviar o arquivo para
            servidor nenhum. Nada entra na grade direto: você confere e
            corrige a prévia antes de aplicar.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Limites honestos: foto torta, sombra, letra miúda e tabela muito
            complexa geram erro de leitura. PDF com texto selecionável lê
            melhor que foto. Células vazias e duvidosas ficam destacadas.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={Boolean(importStatus)}
            onClick={() => {
              if (requireEdit()) importFileRef.current?.click();
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-semibold text-white bg-blue-600 border border-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <FileUp className="w-4 h-4" /> PDF ou imagem da galeria
          </button>
          <button
            type="button"
            disabled={Boolean(importStatus)}
            onClick={() => {
              if (requireEdit()) importCameraRef.current?.click();
            }}
            className={smallButtonClass}
          >
            <Camera className="w-4 h-4" /> Fotografar com a câmera
          </button>
          <input
            ref={importFileRef}
            type="file"
            accept="image/*,application/pdf,.pdf"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleImportScheduleFile(file);
              e.target.value = '';
            }}
          />
          <input
            ref={importCameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleImportScheduleFile(file);
              e.target.value = '';
            }}
          />
        </div>

        {importStatus && (
          <div className="px-3.5 py-2.5 rounded-md border text-sm bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200">
            {importStatus}
          </div>
        )}

        {importPreview && (
          <div className="space-y-4">
            <div className="text-sm text-slate-700 dark:text-slate-300">
              <strong>Prévia de {importSourceName}</strong> ·{' '}
              {importCells.filter((c) => c.texto.trim()).length} de{' '}
              {importPreview.total} células com aula ·{' '}
              {importCells.filter((c) => !c.texto.trim()).length} vazia(s) ·{' '}
              {
                importCells.filter(
                  (c) => c.confianca === 'baixa' || c.confianca === 'media'
                ).length
              }{' '}
              duvidosa(s)
            </div>
            {importPreview.avisos.map((aviso) => (
              <div
                key={aviso}
                className="px-3.5 py-2.5 rounded-md border text-sm bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200"
              >
                {aviso}
              </div>
            ))}

            {config.dias.map((dia) => (
              <div key={dia.id} className="space-y-2">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                  {dia.label}
                </h3>
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                  <table className="min-w-[720px] w-full text-sm">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800">
                        <th className="px-2 py-2 text-left font-semibold">Aula</th>
                        {config.turmas.map((turma) => (
                          <th
                            key={turma.id}
                            className="px-2 py-2 text-left font-semibold"
                          >
                            {turma.nome}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {config.horarios.map((horario) => (
                        <tr
                          key={horario.id}
                          className="border-t border-slate-100 dark:border-slate-800"
                        >
                          <th className="px-2 py-2 text-left font-medium whitespace-nowrap">
                            {horario.rotulo}
                            <span className="block text-[11px] font-normal text-slate-500">
                              {horario.inicio}–{horario.fim}
                            </span>
                          </th>
                          {config.turmas.map((turma) => {
                            const cell = importCells.find(
                              (c) =>
                                c.dia === dia.nome &&
                                c.horario === horario.rotulo &&
                                c.turma === turma.nome
                            );
                            const tone =
                              cell?.confianca === 'vazia'
                                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800'
                                : cell?.confianca === 'baixa'
                                  ? 'bg-red-50 dark:bg-red-950/40 border-red-300 dark:border-red-800'
                                  : cell?.confianca === 'media'
                                    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800'
                                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700';
                            return (
                              <td key={turma.id} className="p-1 align-top">
                                <textarea
                                  value={cell?.texto || ''}
                                  rows={2}
                                  aria-label={`${dia.label}, ${horario.rotulo}, turma ${turma.nome}`}
                                  placeholder="vazia"
                                  onChange={(e) =>
                                    updateImportCell(
                                      dia.nome,
                                      horario.rotulo,
                                      turma.nome,
                                      e.target.value
                                    )
                                  }
                                  className={`w-full min-w-[130px] px-2 py-1.5 text-xs border rounded-md focus:outline-none focus:border-blue-600 text-slate-900 dark:text-slate-100 ${tone}`}
                                />
                                {cell && cell.confianca !== 'alta' && (
                                  <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                                    {cell.confianca === 'vazia'
                                      ? 'vazia — confira'
                                      : `leitura ${cell.confianca} — confira`}
                                  </span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}

            <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
              <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                Como aplicar a prévia?
              </h3>
              <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
                <input
                  type="radio"
                  name="import-apply-mode"
                  checked={importApplyMode === 'nova'}
                  onChange={() => setImportApplyMode('nova')}
                  className="mt-0.5"
                />
                <span>
                  Criar escola nova com este horário (não mexe nas existentes)
                </span>
              </label>
              {importApplyMode === 'nova' && (
                <div className="grid grid-cols-[1fr_120px] gap-2 max-w-md">
                  <input
                    className={inputClass}
                    value={importNewName}
                    aria-label="Nome da nova escola importada"
                    onChange={(e) => setImportNewName(e.target.value)}
                  />
                  <input
                    className={inputClass}
                    type="number"
                    min={2000}
                    max={2100}
                    value={importNewYear}
                    aria-label="Ano da nova escola importada"
                    onChange={(e) => setImportNewYear(Number(e.target.value))}
                  />
                </div>
              )}
              <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
                <input
                  type="radio"
                  name="import-apply-mode"
                  checked={importApplyMode === 'substituir'}
                  onChange={() => setImportApplyMode('substituir')}
                  className="mt-0.5"
                />
                <span>
                  Substituir a grade da escola ativa ({config.nomeEscola}{' '}
                  {config.anoLetivo}, hoje com {registros.length} aula(s))
                </span>
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!canEdit}
                  onClick={() => setConfirmApplyImport(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-40 cursor-pointer"
                >
                  <Check className="w-4 h-4" /> Aplicar prévia conferida
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImportPreview(null);
                    setImportCells([]);
                  }}
                  className={smallButtonClass}
                >
                  <X className="w-3.5 h-3.5" /> Descartar prévia
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <School className="w-6 h-6 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Escola e ano letivo
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Configure turmas, dias e horários para qualquer escola. A EMPMC
                2026 continua sendo o padrão de uma instalação nova.
              </p>
            </div>
          </div>
          {!canEdit && (
            <button type="button" onClick={onRequestUnlock} className={smallButtonClass}>
              <Lock className="w-3.5 h-3.5" /> Ativar edição
            </button>
          )}
        </div>

        {message && (
          <div
            className={`px-3.5 py-2.5 rounded-md border text-sm ${
              message.type === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800 text-red-800 dark:text-red-300'
            }`}
          >
            {message.text}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-[1fr_180px] gap-3">
          <label className="block">
            <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Nome da escola
            </span>
            <input
              className={inputClass}
              value={draft.nomeEscola}
              disabled={!canEdit}
              onChange={(e) => setDraft({ ...draft, nomeEscola: e.target.value })}
              placeholder="Ex.: EMPMC"
            />
          </label>
          <label className="block">
            <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Ano letivo
            </span>
            <input
              className={inputClass}
              type="number"
              min={2000}
              max={2100}
              value={draft.anoLetivo}
              disabled={!canEdit}
              onChange={(e) =>
                setDraft({ ...draft, anoLetivo: Number(e.target.value) })
              }
            />
          </label>
        </div>
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5 space-y-3">
        <h3 className="font-semibold text-slate-900 dark:text-slate-100">
          Cidade do clima (Modo Quadro)
        </h3>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          O Modo Quadro mostra temperatura e previsão desta cidade
          (Open-Meteo, gratuito). Atual:{' '}
          <strong>
            {(draft.climaLocal || CLIMA_LOCAL_PADRAO).cidade}
          </strong>
          . Busque outra cidade, toque nela e salve as configurações.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <input
            className={`${inputClass} min-w-52 flex-1`}
            value={climaBusca}
            disabled={!canEdit}
            placeholder="Nome da cidade (ex.: Contagem)"
            aria-label="Buscar cidade do clima"
            onChange={(e) => setClimaBusca(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                document
                  .getElementById('buscar-cidade-clima')
                  ?.click();
              }
            }}
          />
          <button
            id="buscar-cidade-clima"
            type="button"
            disabled={!canEdit || climaBuscando}
            className={smallButtonClass}
            onClick={async () => {
              setClimaBuscando(true);
              setClimaStatus(null);
              try {
                const cidades = await buscarCidades(climaBusca);
                setClimaResultados(cidades);
                if (!cidades.length) {
                  setClimaStatus(
                    'Nenhuma cidade encontrada com esse nome. Confira a grafia e tente de novo.'
                  );
                }
              } catch (erro) {
                setClimaResultados([]);
                setClimaStatus(
                  erro instanceof Error
                    ? erro.message
                    : 'Não foi possível buscar a cidade agora.'
                );
              } finally {
                setClimaBuscando(false);
              }
            }}
          >
            {climaBuscando ? 'Buscando…' : 'Buscar cidade'}
          </button>
        </div>
        {climaResultados.length > 0 && (
          <ul className="space-y-1.5">
            {climaResultados.map((cidade, idx) => (
              <li key={`${cidade.cidade}-${cidade.latitude}-${idx}`}>
                <button
                  type="button"
                  disabled={!canEdit}
                  className="w-full rounded-md border border-slate-200 px-3 py-2 text-left text-sm hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800 cursor-pointer"
                  onClick={() => {
                    setDraft({
                      ...draft,
                      climaLocal: {
                        cidade: cidade.cidade,
                        latitude: cidade.latitude,
                        longitude: cidade.longitude,
                      },
                    });
                    setClimaResultados([]);
                    setClimaBusca('');
                    setClimaStatus(
                      `Cidade do clima: ${cidade.cidade}. Toque em “Salvar configurações” para valer.`
                    );
                  }}
                >
                  <strong>{cidade.cidade}</strong>
                  {cidade.detalhe ? ` — ${cidade.detalhe}` : ''}
                </button>
              </li>
            ))}
          </ul>
        )}
        {climaStatus && (
          <p className="text-sm text-slate-600 dark:text-slate-300" role="status">
            {climaStatus}
          </p>
        )}
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-semibold text-slate-900 dark:text-slate-100">Turmas</h3>
          <button
            type="button"
            disabled={!canEdit}
            className={smallButtonClass}
            onClick={() =>
              setDraft({
                ...draft,
                turmas: [...draft.turmas, { id: newId('turma'), nome: '' }],
              })
            }
          >
            <Plus className="w-3.5 h-3.5" /> Adicionar turma
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {draft.turmas.map((turma, index) => (
            <div key={turma.id} className="flex items-center gap-1.5">
              <input
                className={inputClass}
                value={turma.nome}
                disabled={!canEdit}
                aria-label={`Turma ${index + 1}`}
                placeholder="Ex.: 6A"
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    turmas: draft.turmas.map((t) =>
                      t.id === turma.id ? { ...t, nome: e.target.value } : t
                    ),
                  })
                }
              />
              <button
                type="button"
                disabled={!canEdit || index === 0}
                className={smallButtonClass}
                aria-label="Mover turma para cima"
                onClick={() => setDraft({ ...draft, turmas: move(draft.turmas, index, -1) })}
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={!canEdit || index === draft.turmas.length - 1}
                className={smallButtonClass}
                aria-label="Mover turma para baixo"
                onClick={() => setDraft({ ...draft, turmas: move(draft.turmas, index, 1) })}
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={!canEdit}
                className={smallButtonClass}
                aria-label={`Remover turma ${turma.nome || index + 1}`}
                onClick={() =>
                  setDraft({
                    ...draft,
                    turmas: draft.turmas.filter((t) => t.id !== turma.id),
                  })
                }
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Renomear uma turma atualiza as aulas dela ao salvar. Remover pede
          confirmação e mostra quantas aulas serão apagadas.
        </p>
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5 space-y-3">
        <h3 className="font-semibold text-slate-900 dark:text-slate-100">Dias de aula</h3>
        <div className="flex flex-wrap gap-2">
          {DIAS_SEMANA.map((dia) => {
            const active = draft.dias.some((d) => d.diaNum === dia.diaNum);
            return (
              <button
                key={dia.diaNum}
                type="button"
                disabled={!canEdit}
                onClick={() => {
                  if (active) {
                    setDraft({
                      ...draft,
                      dias: draft.dias.filter((d) => d.diaNum !== dia.diaNum),
                    });
                  } else {
                    const known = DEFAULT_ESCOLA_CONFIG.dias.find(
                      (d) => d.diaNum === dia.diaNum
                    );
                    setDraft({
                      ...draft,
                      dias: [
                        ...draft.dias,
                        known
                          ? { ...known }
                          : { id: newId('dia'), ...dia },
                      ].sort((a, b) => {
                        const order = [1, 2, 3, 4, 5, 6, 0];
                        return order.indexOf(a.diaNum) - order.indexOf(b.diaNum);
                      }),
                    });
                  }
                }}
                className={`px-3 py-2 text-sm font-medium rounded-md border cursor-pointer disabled:opacity-40 ${
                  active
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                {dia.label}
              </button>
            );
          })}
        </div>
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-semibold text-slate-900 dark:text-slate-100">
            Horários de aula
          </h3>
          <button
            type="button"
            disabled={!canEdit}
            className={smallButtonClass}
            onClick={() =>
              setDraft({
                ...draft,
                horarios: [
                  ...draft.horarios,
                  {
                    id: newId('horario'),
                    rotulo: `${draft.horarios.length + 1}°`,
                    inicio: '07:00',
                    fim: '07:50',
                  },
                ],
              })
            }
          >
            <Plus className="w-3.5 h-3.5" /> Adicionar horário
          </button>
        </div>
        <div className="space-y-2">
          {draft.horarios.map((horario, index) => (
            <div
              key={horario.id}
              className="grid grid-cols-[72px_1fr_1fr_auto_auto_auto] max-sm:grid-cols-[64px_1fr_1fr_auto] items-center gap-1.5"
            >
              <input
                className={inputClass}
                value={horario.rotulo}
                disabled={!canEdit}
                aria-label={`Rótulo do horário ${index + 1}`}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    horarios: draft.horarios.map((h) =>
                      h.id === horario.id ? { ...h, rotulo: e.target.value } : h
                    ),
                  })
                }
              />
              <input
                className={inputClass}
                type="time"
                value={horario.inicio}
                disabled={!canEdit}
                aria-label={`Início do horário ${horario.rotulo}`}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    horarios: draft.horarios.map((h) =>
                      h.id === horario.id ? { ...h, inicio: e.target.value } : h
                    ),
                  })
                }
              />
              <input
                className={inputClass}
                type="time"
                value={horario.fim}
                disabled={!canEdit}
                aria-label={`Fim do horário ${horario.rotulo}`}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    horarios: draft.horarios.map((h) =>
                      h.id === horario.id ? { ...h, fim: e.target.value } : h
                    ),
                  })
                }
              />
              <button
                type="button"
                disabled={!canEdit || index === 0}
                className={`${smallButtonClass} max-sm:hidden`}
                aria-label="Mover horário para cima"
                onClick={() =>
                  setDraft({ ...draft, horarios: move(draft.horarios, index, -1) })
                }
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={!canEdit || index === draft.horarios.length - 1}
                className={`${smallButtonClass} max-sm:hidden`}
                aria-label="Mover horário para baixo"
                onClick={() =>
                  setDraft({ ...draft, horarios: move(draft.horarios, index, 1) })
                }
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={!canEdit}
                className={smallButtonClass}
                aria-label={`Remover horário ${horario.rotulo}`}
                onClick={() =>
                  setDraft({
                    ...draft,
                    horarios: draft.horarios.filter((h) => h.id !== horario.id),
                  })
                }
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={prepareSave}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 cursor-pointer"
          >
            <Save className="w-4 h-4" /> Salvar configurações
          </button>
          <button type="button" onClick={exportBackup} className={smallButtonClass}>
            <Download className="w-3.5 h-3.5" /> Exportar backup JSON
          </button>
          <button
            type="button"
            onClick={() => {
              if (requireEdit()) fileRef.current?.click();
            }}
            className={smallButtonClass}
          >
            <Upload className="w-3.5 h-3.5" /> Importar backup JSON
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void importBackup(file);
              e.target.value = '';
            }}
          />
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          O backup JSON exporta a escola ativa. Ao importar, o backup entra
          como escola nova na lista, sem sobrescrever nenhuma existente —
          inclusive backups antigos de escola única.
        </p>
      </section>

      <HistoricoPanel
        snapshots={historicoSnapshots}
        escolas={escolas}
        ativaId={ativaId}
        desfazerSnapshot={desfazerSnapshot}
        aviso={historicoAviso}
        canEdit={canEdit}
        onRequestUnlock={onRequestUnlock}
        onManualSnapshot={onManualSnapshot}
        onRestoreSnapshot={onRestoreSnapshot}
        onUndo={onUndoHistorico}
        onDeleteSnapshot={onDeleteSnapshot}
      />

      <ConfirmModal
        open={Boolean(pendingSave)}
        title="Remover itens com aulas?"
        description="Salvar estas configurações apaga as aulas dos itens removidos. A versão atual é guardada no histórico antes, para desfazer depois. Confira o impacto antes de continuar."
        details={pendingSave?.details || []}
        confirmLabel="Salvar e remover aulas"
        variant="danger"
        onCancel={() => setPendingSave(null)}
        onConfirm={() => {
          if (!pendingSave) return;
          const payload: EscolaApplyPayload = {
            config: pendingSave.config,
            registros: pendingSave.registros,
            motivoSnapshot: 'salvar-configuracoes',
          };
          const afterApply = pendingSave.afterApply;
          onApply(payload);
          setPendingSave(null);
          if (afterApply) {
            afterApply(payload);
          } else {
            setMessage({
              type: 'ok',
              text: 'Configurações salvas e aulas removidas.',
            });
          }
        }}
      />
      <ConfirmModal
        open={Boolean(pendingImport)}
        title="Importar backup como escola nova?"
        description="O backup entrará na lista de escolas salvas e será ativado. Nenhuma escola existente será sobrescrita, e a versão atual da escola ativa é guardada no histórico antes."
        details={
          pendingImport
            ? pendingImport.flatMap((nova) => [
                `${nova.config.nomeEscola} ${nova.config.anoLetivo}`,
                `${nova.registros.length} registro(s) de aula`,
                `${nova.config.turmas.length} turma(s), ${nova.config.dias.length} dia(s), ${nova.config.horarios.length} horário(s)`,
              ])
            : []
        }
        confirmLabel="Importar como nova escola"
        variant="danger"
        onCancel={() => setPendingImport(null)}
        onConfirm={() => {
          if (!pendingImport) return;
          const novas = pendingImport;
          setPendingImport(null);
          const flush = flushDraft((payload) =>
            onImportEscolas(novas, payload)
          );
          if (flush.ok) onImportEscolas(novas, flush.payload);
        }}
      />
      <ConfirmModal
        open={confirmApplyImport}
        title={
          importApplyMode === 'nova'
            ? 'Criar escola nova com a prévia?'
            : 'Substituir a grade da escola ativa?'
        }
        description={
          importApplyMode === 'nova'
            ? `Será criada e ativada a escola ${importNewName || 'Horário importado'} ${importNewYear} com as aulas da prévia. Nenhuma escola existente será alterada.`
            : `A grade atual de ${config.nomeEscola} ${config.anoLetivo} será substituída pelas aulas da prévia. Confira o impacto antes de continuar.`
        }
        details={[
          `Prévia: ${previewCellsToRegistros(importCells).length} aula(s)`,
          importApplyMode === 'nova'
            ? 'Escolas existentes: sem alteração'
            : `Grade atual: ${registros.length} aula(s) serão substituídas`,
          `Células vazias na prévia: ${importCells.filter((c) => !c.texto.trim()).length}`,
        ]}
        confirmLabel={
          importApplyMode === 'nova'
            ? 'Criar escola nova'
            : 'Substituir grade'
        }
        variant="danger"
        onCancel={() => setConfirmApplyImport(false)}
        onConfirm={() => {
          setConfirmApplyImport(false);
          applyImportPreview();
        }}
      />
      <ConfirmModal
        open={Boolean(pendingDelete)}
        title="Excluir esta escola salva?"
        description={
          pendingDelete
            ? escolas.length === 1
              ? `Esta é a única escola salva. Excluir ${pendingDelete.config.nomeEscola} ${pendingDelete.config.anoLetivo} apaga a grade dela e coloca o padrão EMPMC 2026 no lugar, para o sistema não ficar sem escola.`
              : `A escola ${pendingDelete.config.nomeEscola} ${pendingDelete.config.anoLetivo} e todos os dados dela serão apagados deste navegador. As outras escolas salvas não são afetadas.`
            : ''
        }
        details={
          pendingDelete
            ? [
                `${pendingDelete.config.nomeEscola} ${pendingDelete.config.anoLetivo}`,
                `${pendingDelete.registros.length} aula(s) na grade`,
                `${pendingDelete.emails.length} professor(es) cadastrado(s)`,
                pendingDelete.id === ativaId
                  ? 'É a escola ativa; outra será ativada em seguida.'
                  : 'Não é a escola ativa.',
                'Uma versão dela fica guardada no histórico (aba Escola) e pode ser restaurada depois.',
              ]
            : []
        }
        confirmLabel="Excluir escola"
        variant="danger"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (!pendingDelete) return;
          const alvo = pendingDelete;
          setPendingDelete(null);
          if (alvo.id === ativaId) {
            onDeleteEscola(alvo.id);
          } else {
            const flush = flushDraft((payload) =>
              onDeleteEscola(alvo.id, payload)
            );
            if (flush.ok) onDeleteEscola(alvo.id, flush.payload);
          }
        }}
      />
    </div>
  );
};
