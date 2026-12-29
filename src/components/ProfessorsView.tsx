import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Download,
  Eye,
  Filter,
  Mail,
  Search,
  Upload,
  X,
} from 'lucide-react';
import {
  ControleRegistro,
  DispatchConfig,
  EmailEntry,
  FeriadoItem,
  RegistroAula,
} from '../types/schedule';
import {
  buildEmailHtml,
  buildFeriadosSet,
  buildICSForProfessor,
  buscarEmailProf,
  capitalize,
  getLabelDia,
  normalizar,
} from '../utils/scheduleParser';
import { ProfessorWorkloadModal } from './ProfessorWorkloadModal';

interface ProfessorsViewProps {
  registros: RegistroAula[];
  professores: string[];
  coresProf: Record<string, string>;
  emailEntries: EmailEntry[];
  controle: Record<string, ControleRegistro>;
  feriados: FeriadoItem[];
  dispatchConfig: DispatchConfig;
  canEdit: boolean;
  onRequestUnlock: () => void;
  onUpdateEmailEntries: (entries: EmailEntry[]) => void;
  onFilterProfessorInGrid: (prof: string) => void;
}

export const ProfessorsView: React.FC<ProfessorsViewProps> = ({
  registros,
  professores,
  coresProf,
  emailEntries,
  controle,
  feriados,
  dispatchConfig,
  canEdit,
  onRequestUnlock,
  onUpdateEmailEntries,
  onFilterProfessorInGrid,
}) => {
  const [search, setSearch] = useState('');
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [previewProf, setPreviewProf] = useState<string | null>(null);
  const [summaryProf, setSummaryProf] = useState<string | null>(null);
  const [editingProf, setEditingProf] = useState<string | null>(null);
  const [editEmailVal, setEditEmailVal] = useState('');
  const limiteAulas = dispatchConfig.limiteAulasSemanais ?? 15;

  const emailMap = useMemo(() => {
    const map: Record<string, string> = {};
    emailEntries.forEach((e) => {
      const k = normalizar(e.nome);
      if (k && e.email) map[k] = e.email.trim().toLowerCase();
    });
    return map;
  }, [emailEntries]);

  const profStats = useMemo(() => {
    const map: Record<
      string,
      { aulas: RegistroAula[]; turmas: Set<string>; dias: Set<string> }
    > = {};
    registros.forEach((r) => {
      if (r.tipo !== 'regular') return;
      if (!map[r.professor]) {
        map[r.professor] = { aulas: [], turmas: new Set(), dias: new Set() };
      }
      map[r.professor].aulas.push(r);
      map[r.professor].turmas.add(r.turma);
      map[r.professor].dias.add(getLabelDia(r.dia));
    });
    return map;
  }, [registros]);

  const filteredProfs = useMemo(() => {
    const q = normalizar(search);
    if (!q) return professores;
    return professores.filter((p) => normalizar(p).includes(q));
  }, [professores, search]);

  const matchedCount = useMemo(() => {
    return professores.filter((p) => Boolean(buscarEmailProf(normalizar(p), emailMap)))
      .length;
  }, [professores, emailMap]);

  const handleSaveInlineEmail = (prof: string) => {
    const trimmed = editEmailVal.trim().toLowerCase();
    const chave = normalizar(prof);
    const filtered = emailEntries.filter((e) => normalizar(e.nome) !== chave);
    if (trimmed && trimmed.includes('@')) {
      filtered.push({ nome: prof, email: trimmed });
    }
    onUpdateEmailEntries(filtered);
    setEditingProf(null);
  };

  const handleBulkImport = () => {
    const lines = bulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const nextMap: Record<string, EmailEntry> = {};
    emailEntries.forEach((e) => {
      nextMap[normalizar(e.nome)] = e;
    });

    lines.forEach((line) => {
      const parts = line.split(/[\t,;]+/).map((p) => p.trim());
      if (parts.length >= 2) {
        const nome = parts[0];
        const email = parts.find((p) => p.includes('@'))?.toLowerCase();
        if (nome && email) {
          nextMap[normalizar(nome)] = { nome, email };
        }
      }
    });

    onUpdateEmailEntries(Object.values(nextMap));
    setBulkText('');
    setBulkOpen(false);
  };

  const handleDownloadICS = (prof: string) => {
    const aulas = profStats[prof]?.aulas || [];
    const feriadosSet = buildFeriadosSet(feriados);
    const ics = buildICSForProfessor(
      prof,
      aulas,
      dispatchConfig.dataInicio,
      dispatchConfig.dataFim,
      feriadosSet
    );
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `horario-${normalizar(prof).toLowerCase().replace(/\s+/g, '-')}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const previewHtml = useMemo(() => {
    if (!previewProf) return '';
    const aulas = profStats[previewProf]?.aulas || [];
    const cor = coresProf[previewProf] || '#1a73e8';
    return buildEmailHtml(
      previewProf,
      aulas,
      cor,
      dispatchConfig.dataInicio,
      dispatchConfig.dataFim
    ).htmlBody;
  }, [previewProf, profStats, coresProf, dispatchConfig]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5">
        <div className="min-w-0">
          <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
            Professores e Mapeamento de Emails
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {professores.length} professores regulares · {matchedCount} com email vinculado ·{' '}
            {Object.keys(controle).length} já notificados
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 w-full sm:w-auto">
          <div className="relative flex-1 sm:flex-none min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar professor ou disciplina..."
              className="pl-9 pr-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md w-full sm:w-64 focus:outline-none focus:border-blue-600"
            />
          </div>
          {canEdit ? (
            <button
              type="button"
              onClick={() => setBulkOpen((prev) => !prev)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              Colar Lista de Emails
            </button>
          ) : (
            <button
              type="button"
              onClick={onRequestUnlock}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded-md hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Desbloquear para editar
            </button>
          )}
        </div>
      </div>

      {canEdit && bulkOpen && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Importar Emails em Lote (formato da aba "email")
            </h3>
            <button
              type="button"
              onClick={() => setBulkOpen(false)}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Cole linhas diretamente da planilha Google (Nome e Email separados por Tab, vírgula ou ponto-e-vírgula). O sistema faz o cruzamento automático igual à função{' '}
            <span className="font-mono">_buscarEmailProf</span>.
          </p>
          <textarea
            rows={5}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            placeholder={'MEL\tmel@escola.edu.br\nLUCIANA\tluciana@escola.edu.br\nTATIANA, tatiana@escola.edu.br'}
            className="w-full p-3 text-xs font-mono border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setBulkOpen(false)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleBulkImport}
              className="px-4 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 cursor-pointer"
            >
              Processar e Vincular
            </button>
          </div>
        </div>
      )}

      {/* Mobile card list */}
      <div className="md:hidden space-y-2.5">
        {filteredProfs.map((prof) => {
          const cor = coresProf[prof] || '#1a73e8';
          const stat = profStats[prof];
          const chave = normalizar(prof);
          const matchedEmail = buscarEmailProf(chave, emailMap);
          const enviado = controle[chave];
          const isEditing = editingProf === prof;
          const totalAulas = stat?.aulas.length || 0;

          return (
            <div
              key={prof}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setSummaryProf(prof)}
                  className="flex items-center gap-2 text-left min-w-0 cursor-pointer"
                >
                  <span
                    className="w-3 h-3 rounded-sm shrink-0"
                    style={{ backgroundColor: cor }}
                  />
                  <span className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                    {capitalize(prof)}
                  </span>
                </button>
                <span
                  className={`px-2 py-0.5 rounded font-mono tabular-nums text-[11px] font-semibold shrink-0 ${
                    totalAulas > limiteAulas
                      ? 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {totalAulas} aula(s)
                </span>
              </div>

              <div className="text-xs text-slate-600 dark:text-slate-400">
                <span className="font-medium text-slate-500 dark:text-slate-500">Turmas:</span>{' '}
                {stat ? Array.from(stat.turmas).sort().join(' · ') : '—'}
              </div>

              <div className="text-xs flex items-center justify-between gap-2 flex-wrap">
                {canEdit && isEditing ? (
                  <div className="flex items-center gap-1.5 w-full">
                    <input
                      type="email"
                      value={editEmailVal}
                      onChange={(e) => setEditEmailVal(e.target.value)}
                      placeholder="professor@escola.edu.br"
                      className="flex-1 min-w-0 px-2.5 py-1.5 text-xs border border-blue-500 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded focus:outline-none"
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSaveInlineEmail(prof);
                        if (e.key === 'Escape') setEditingProf(null);
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveInlineEmail(prof)}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded hover:bg-blue-700 cursor-pointer shrink-0"
                    >
                      OK
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() => {
                        if (!canEdit) return;
                        setEditingProf(prof);
                        setEditEmailVal(matchedEmail || '');
                      }}
                      className={`inline-flex items-center gap-1.5 min-w-0 ${
                        canEdit ? 'cursor-pointer hover:underline' : 'cursor-default'
                      }`}
                    >
                      <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      {matchedEmail ? (
                        <span className="font-mono text-slate-800 dark:text-slate-200 truncate">
                          {matchedEmail}
                        </span>
                      ) : (
                        <span className={canEdit ? 'text-amber-700 dark:text-amber-400' : 'text-slate-400 dark:text-slate-500'}>
                          {canEdit ? 'Adicionar email...' : 'Não cadastrado'}
                        </span>
                      )}
                    </button>

                    {enviado ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Enviado
                      </span>
                    ) : (
                      <span className="text-slate-500 dark:text-slate-400 shrink-0">Pendente</span>
                    )}
                  </>
                )}
              </div>

              <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setSummaryProf(prof)}
                  className="inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded cursor-pointer"
                >
                  <BarChart3 className="w-3.5 h-3.5 shrink-0" />
                  <span>Carga</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewProf(prof)}
                  className="inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5 shrink-0" />
                  <span>Email</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadICS(prof)}
                  className="inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>.ICS</span>
                </button>
                <button
                  type="button"
                  onClick={() => onFilterProfessorInGrid(prof)}
                  className="inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded cursor-pointer"
                >
                  <Filter className="w-3.5 h-3.5 shrink-0" />
                  <span>Grade</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Desktop table */}
      <div className="hidden md:block bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-left text-xs font-semibold text-slate-600 dark:text-slate-300">
              <th className="px-4 py-3">Professor / Disciplina</th>
              <th className="px-4 py-3 text-right">Aulas/Sem</th>
              <th className="px-4 py-3">Turmas</th>
              <th className="px-4 py-3">Email Vinculado</th>
              <th className="px-4 py-3">Status Envio</th>
              <th className="px-4 py-3 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredProfs.map((prof) => {
              const cor = coresProf[prof] || '#1a73e8';
              const stat = profStats[prof];
              const chave = normalizar(prof);
              const matchedEmail = buscarEmailProf(chave, emailMap);
              const enviado = controle[chave];
              const isEditing = editingProf === prof;

              return (
                <tr
                  key={prof}
                  className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors"
                >
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => setSummaryProf(prof)}
                      title="Ver resumo de carga horária semanal"
                      className="flex items-center gap-2.5 text-left hover:underline cursor-pointer"
                    >
                      <span
                        className="w-3 h-3 rounded-sm shrink-0"
                        style={{ backgroundColor: cor }}
                      />
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {capitalize(prof)}
                      </span>
                    </button>
                  </td>

                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    <button
                      type="button"
                      onClick={() => setSummaryProf(prof)}
                      title="Comparar com o limite da configuração de despacho"
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold cursor-pointer transition-colors ${
                        (stat?.aulas.length || 0) > limiteAulas
                          ? 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {stat?.aulas.length || 0}
                      {(stat?.aulas.length || 0) > limiteAulas && (
                        <span className="text-[10px]">
                          (+{(stat?.aulas.length || 0) - limiteAulas})
                        </span>
                      )}
                    </button>
                  </td>

                  <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                    {stat ? Array.from(stat.turmas).sort().join(' · ') : '—'}
                  </td>

                  <td className="px-4 py-3">
                    {canEdit && isEditing ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="email"
                          value={editEmailVal}
                          onChange={(e) => setEditEmailVal(e.target.value)}
                          placeholder="professor@escola.edu.br"
                          className="px-2.5 py-1 text-xs border border-blue-500 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded w-56 focus:outline-none"
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSaveInlineEmail(prof);
                            if (e.key === 'Escape') setEditingProf(null);
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveInlineEmail(prof)}
                          className="px-2.5 py-1 text-xs font-medium text-white bg-blue-600 rounded hover:bg-blue-700 cursor-pointer"
                        >
                          OK
                        </button>
                      </div>
                    ) : canEdit ? (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingProf(prof);
                          setEditEmailVal(matchedEmail || '');
                        }}
                        className="inline-flex items-center gap-1.5 text-xs hover:underline cursor-pointer"
                      >
                        <Mail className="w-3.5 h-3.5 text-slate-400" />
                        {matchedEmail ? (
                          <span className="text-slate-800 dark:text-slate-200 font-mono">
                            {matchedEmail}
                          </span>
                        ) : (
                          <span className="text-amber-700 dark:text-amber-400">
                            Adicionar email...
                          </span>
                        )}
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                        <Mail className="w-3.5 h-3.5 text-slate-400" />
                        {matchedEmail ? (
                          <span className="text-slate-800 dark:text-slate-200 font-mono">
                            {matchedEmail}
                          </span>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-500">
                            Não cadastrado
                          </span>
                        )}
                      </span>
                    )}
                  </td>

                  <td className="px-4 py-3 text-xs">
                    {enviado ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium tabular-nums">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Enviado ({enviado.dataEnvio})
                      </span>
                    ) : (
                      <span className="text-slate-500 dark:text-slate-400">Pendente</span>
                    )}
                  </td>

                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSummaryProf(prof)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:border-blue-400 dark:hover:border-blue-600 transition-colors cursor-pointer"
                        title="Resumo de carga horária semanal"
                      >
                        <BarChart3 className="w-3.5 h-3.5" />
                        Resumo
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewProf(prof)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:border-slate-300 dark:hover:border-slate-600 transition-colors cursor-pointer"
                        title="Pré-visualizar email HTML"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Email
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadICS(prof)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:border-slate-300 dark:hover:border-slate-600 transition-colors cursor-pointer"
                        title="Baixar arquivo .ics com feriados excluídos"
                      >
                        <Download className="w-3.5 h-3.5" />
                        .ICS
                      </button>
                      <button
                        type="button"
                        onClick={() => onFilterProfessorInGrid(prof)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors cursor-pointer"
                      >
                        <Filter className="w-3.5 h-3.5" />
                        Grade
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {previewProf && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-lg overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Pré-visualização do Email — {capitalize(previewProf)}
              </h3>
              <button
                type="button"
                onClick={() => setPreviewProf(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div
              className="p-5 overflow-y-auto bg-slate-100 dark:bg-slate-950"
              dangerouslySetInnerHTML={{ __html: previewHtml }}
            />
          </div>
        </div>
      )}
      <ProfessorWorkloadModal
        professor={summaryProf}
        registros={registros}
        corProf={summaryProf ? coresProf[summaryProf] : undefined}
        limiteAulas={limiteAulas}
        onClose={() => setSummaryProf(null)}
        onFilterInGrid={onFilterProfessorInGrid}
      />
    </div>
  );
};
