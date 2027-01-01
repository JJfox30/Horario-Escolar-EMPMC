import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Lock,
  Plus,
  RotateCcw,
  Save,
  School,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  DispatchConfig,
  EmailEntry,
  EscolaConfig,
  FeriadoItem,
  RegistroAula,
} from '../types/schedule';
import {
  cloneEscolaConfig,
  DEFAULT_ESCOLA_CONFIG,
  sanitizeEscolaConfig,
  validateEscolaConfig,
} from '../utils/escolaConfig';
import { normalizar } from '../utils/scheduleParser';
import { getDefaultRegistros } from '../data/defaultSchedule';
import { ConfirmModal } from './ConfirmModal';

export interface EscolaApplyPayload {
  config: EscolaConfig;
  registros: RegistroAula[];
  emails?: EmailEntry[];
  feriados?: FeriadoItem[];
  dispatchConfig?: DispatchConfig;
  limparControle?: boolean;
}

interface SchoolSettingsViewProps {
  config: EscolaConfig;
  registros: RegistroAula[];
  emailEntries: EmailEntry[];
  feriados: FeriadoItem[];
  dispatchConfig: DispatchConfig;
  canEdit: boolean;
  onRequestUnlock: () => void;
  onApply: (payload: EscolaApplyPayload) => void;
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
  feriados,
  dispatchConfig,
  canEdit,
  onRequestUnlock,
  onApply,
}) => {
  const [draft, setDraft] = useState<EscolaConfig>(() => cloneEscolaConfig(config));
  const [message, setMessage] = useState<{ type: 'ok' | 'erro'; text: string } | null>(null);
  const [pendingSave, setPendingSave] = useState<{
    config: EscolaConfig;
    registros: RegistroAula[];
    details: string[];
  } | null>(null);
  const [pendingImport, setPendingImport] = useState<EscolaApplyPayload | null>(null);
  const [confirmNovaEscola, setConfirmNovaEscola] = useState(false);
  const [manterProfessores, setManterProfessores] = useState(true);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(cloneEscolaConfig(config));
  }, [config]);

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

  const prepareSave = () => {
    if (!canEdit) {
      onRequestUnlock();
      return;
    }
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
    if (error) {
      setMessage({ type: 'erro', text: error });
      return;
    }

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
      // Records from turmas/dias/horários outside the old configuration are
      // kept as-is unless they match a removed item.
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

    if (details.length > 0) {
      setPendingSave({ config: clean, registros: nextRegistros, details });
      return;
    }
    onApply({ config: clean, registros: nextRegistros });
    setMessage({ type: 'ok', text: 'Configurações da escola salvas.' });
  };

  const exportBackup = () => {
    const payload = {
      versao: 1,
      exportadoEm: new Date().toISOString(),
      escolaConfig: config,
      registros,
      emails: emailEntries,
      feriados,
      dispatchConfig,
    };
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
      const parsed = JSON.parse(await file.text()) as Record<string, unknown>;
      const nextConfig = sanitizeEscolaConfig(parsed.escolaConfig);
      const error = validateEscolaConfig(nextConfig);
      if (error) throw new Error(error);
      if (!Array.isArray(parsed.registros)) {
        throw new Error('Arquivo sem a lista de aulas (registros).');
      }
      setPendingImport({
        config: nextConfig,
        registros: parsed.registros as RegistroAula[],
        emails: Array.isArray(parsed.emails)
          ? (parsed.emails as EmailEntry[])
          : undefined,
        feriados: Array.isArray(parsed.feriados)
          ? (parsed.feriados as FeriadoItem[])
          : undefined,
        dispatchConfig:
          parsed.dispatchConfig && typeof parsed.dispatchConfig === 'object'
            ? (parsed.dispatchConfig as DispatchConfig)
            : undefined,
        limparControle: true,
      });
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
            disabled={!canEdit}
            onClick={() => fileRef.current?.click()}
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

        <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
          <h3 className="font-semibold text-slate-900 dark:text-slate-100">
            Trocar de escola ou ano
          </h3>
          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={manterProfessores}
              disabled={!canEdit}
              onChange={(e) => setManterProfessores(e.target.checked)}
              className="w-4 h-4"
            />
            Manter cadastro/e-mails dos professores ao começar do zero
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => setConfirmNovaEscola(true)}
              className={smallButtonClass}
            >
              Começar nova escola/ano (grade vazia)
            </button>
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => setConfirmRestore(true)}
              className={smallButtonClass}
            >
              <RotateCcw className="w-3.5 h-3.5" /> Restaurar padrão EMPMC 2026
            </button>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Antes de trocar, exporte o backup JSON. A grade vazia já mostra as
            turmas, dias e horários configurados para preencher célula a célula.
          </p>
        </div>
      </section>

      <ConfirmModal
        open={Boolean(pendingSave)}
        title="Remover itens com aulas?"
        description="Salvar estas configurações apaga as aulas dos itens removidos. Confira o impacto antes de continuar."
        details={pendingSave?.details || []}
        confirmLabel="Salvar e remover aulas"
        variant="danger"
        onCancel={() => setPendingSave(null)}
        onConfirm={() => {
          if (!pendingSave) return;
          onApply({ config: pendingSave.config, registros: pendingSave.registros });
          setPendingSave(null);
          setMessage({ type: 'ok', text: 'Configurações salvas e aulas removidas.' });
        }}
      />
      <ConfirmModal
        open={Boolean(pendingImport)}
        title="Importar backup e substituir os dados?"
        description="A configuração, a grade e os demais dados do backup substituirão os dados atuais neste navegador."
        details={
          pendingImport
            ? [
                `${pendingImport.config.nomeEscola} ${pendingImport.config.anoLetivo}`,
                `${pendingImport.registros.length} registro(s) de aula`,
                `${pendingImport.config.turmas.length} turma(s), ${pendingImport.config.dias.length} dia(s), ${pendingImport.config.horarios.length} horário(s)`,
              ]
            : []
        }
        confirmLabel="Importar backup"
        variant="danger"
        onCancel={() => setPendingImport(null)}
        onConfirm={() => {
          if (!pendingImport) return;
          onApply(pendingImport);
          setPendingImport(null);
          setMessage({ type: 'ok', text: 'Backup importado.' });
        }}
      />
      <ConfirmModal
        open={confirmNovaEscola}
        title="Começar nova escola/ano com grade vazia?"
        description={`A grade atual será apagada e a configuração acima (${draft.nomeEscola || 'escola'} ${draft.anoLetivo}) será aplicada. ${manterProfessores ? 'Os e-mails dos professores serão mantidos.' : 'Os e-mails dos professores também serão apagados.'}`}
        confirmLabel="Apagar grade e começar"
        variant="danger"
        onCancel={() => setConfirmNovaEscola(false)}
        onConfirm={() => {
          const clean = sanitizeEscolaConfig(draft);
          const error = validateEscolaConfig(clean);
          if (error) {
            setConfirmNovaEscola(false);
            setMessage({ type: 'erro', text: error });
            return;
          }
          onApply({
            config: clean,
            registros: [],
            emails: manterProfessores ? emailEntries : [],
            limparControle: true,
          });
          setConfirmNovaEscola(false);
          setMessage({ type: 'ok', text: 'Nova grade vazia criada.' });
        }}
      />
      <ConfirmModal
        open={confirmRestore}
        title="Restaurar padrão EMPMC 2026?"
        description="A configuração e a grade voltarão ao padrão original da EMPMC 2026, substituindo os dados atuais."
        confirmLabel="Restaurar padrão"
        variant="danger"
        onCancel={() => setConfirmRestore(false)}
        onConfirm={() => {
          onApply({
            config: cloneEscolaConfig(DEFAULT_ESCOLA_CONFIG),
            registros: getDefaultRegistros(),
            limparControle: true,
          });
          setConfirmRestore(false);
          setMessage({ type: 'ok', text: 'Padrão EMPMC 2026 restaurado.' });
        }}
      />
    </div>
  );
};
