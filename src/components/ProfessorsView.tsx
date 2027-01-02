import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Download,
  Eye,
  Filter,
  Mail,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ControleRegistro,
  DispatchConfig,
  EmailEntry,
  MateriaEntry,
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
import {
  emailValido,
  mergeProfessores,
  parseListaProfessores,
  upsertProfessor,
} from '../utils/professoresCadastro';

interface ProfessorsViewProps {
  registros: RegistroAula[];
  professores: string[];
  coresProf: Record<string, string>;
  emailEntries: EmailEntry[];
  materias: MateriaEntry[];
  controle: Record<string, ControleRegistro>;
  feriados: FeriadoItem[];
  dispatchConfig: DispatchConfig;
  canEdit: boolean;
  onRequestUnlock: () => void;
  onUpdateEmailEntries: (entries: EmailEntry[]) => void;
  onRenameProfessor: (
    nomeAntigo: string,
    nomeNovo: string,
    emailNovo: string
  ) => { aulasAtualizadas: number; merged: boolean };
  onFilterProfessorInGrid: (prof: string) => void;
  /** Busca vinda da auditoria de cadastros (nonce força reaplicar). */
  buscaExterna?: { texto: string; nonce: number } | null;
  /**
   * "Cadastrar professor" vindo da auditoria: abre o formulário
   * pré-preenchido, sem salvar nada — quem confirma é o usuário.
   */
  novoProfessorExterno?: {
    nome: string;
    sigla?: string;
    nonce: number;
  } | null;
}

export const ProfessorsView: React.FC<ProfessorsViewProps> = ({
  registros,
  professores,
  coresProf,
  emailEntries,
  materias,
  controle,
  feriados,
  dispatchConfig,
  canEdit,
  onRequestUnlock,
  onUpdateEmailEntries,
  onRenameProfessor,
  onFilterProfessorInGrid,
  buscaExterna,
  novoProfessorExterno,
}) => {
  const [search, setSearch] = useState('');
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [newProfNome, setNewProfNome] = useState('');
  const [newProfEmail, setNewProfEmail] = useState('');
  const [newProfMateria, setNewProfMateria] = useState('');
  const [message, setMessage] = useState<{
    type: 'ok' | 'erro';
    text: string;
  } | null>(null);
  const [previewProf, setPreviewProf] = useState<string | null>(null);
  const [summaryProf, setSummaryProf] = useState<string | null>(null);
  const [editingProf, setEditingProf] = useState<string | null>(null);
  const [editEmailVal, setEditEmailVal] = useState('');
  const [editingCadastro, setEditingCadastro] = useState<{
    nomeAntigo: string;
    nome: string;
    email: string;
  } | null>(null);
  const limiteAulas = dispatchConfig.limiteAulasSemanais ?? 15;

  // Navegação da auditoria de cadastros: busca e formulário de cadastro
  // pré-preenchido (nada é salvo sem o usuário confirmar).
  const buscaExternaAplicada = useRef(0);
  useEffect(() => {
    if (!buscaExterna || buscaExterna.nonce === buscaExternaAplicada.current) {
      return;
    }
    buscaExternaAplicada.current = buscaExterna.nonce;
    setSearch(buscaExterna.texto);
  }, [buscaExterna]);

  const novoProfessorAplicado = useRef(0);
  useEffect(() => {
    if (
      !novoProfessorExterno ||
      novoProfessorExterno.nonce === novoProfessorAplicado.current
    ) {
      return;
    }
    novoProfessorAplicado.current = novoProfessorExterno.nonce;
    setSearch('');
    setBulkOpen(false);
    setAddOpen(true);
    setNewProfNome(novoProfessorExterno.nome);
    setNewProfEmail('');
    setNewProfMateria(
      novoProfessorExterno.sigla &&
        materias.some(
          (m) => normalizar(m.sigla) === normalizar(novoProfessorExterno.sigla!)
        )
        ? novoProfessorExterno.sigla
        : ''
    );
    if (!canEdit) onRequestUnlock();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [novoProfessorExterno]);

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

  // Numa escola nova ainda não há aulas, mas o cadastro importado/manual
  // precisa aparecer aqui. A lista é a união grade + cadastro.
  const todosProfessores = useMemo(
    () => mergeProfessores(professores, emailEntries),
    [professores, emailEntries]
  );

  const filteredProfs = useMemo(() => {
    const q = normalizar(search);
    if (!q) return todosProfessores;
    return todosProfessores.filter((p) => normalizar(p).includes(q));
  }, [todosProfessores, search]);

  const matchedCount = useMemo(() => {
    return todosProfessores.filter((p) =>
      Boolean(buscarEmailProf(normalizar(p), emailMap))
    ).length;
  }, [todosProfessores, emailMap]);

  const handleSaveInlineEmail = (prof: string) => {
    const trimmed = editEmailVal.trim().toLowerCase();
    if (trimmed && !emailValido(trimmed)) {
      setMessage({ type: 'erro', text: `E-mail inválido para ${capitalize(prof)}.` });
      return;
    }
    // Limpar o e-mail não apaga o professor cadastrado.
    onUpdateEmailEntries(upsertProfessor(emailEntries, prof, trimmed));
    setEditingProf(null);
    setMessage({
      type: 'ok',
      text: trimmed
        ? `E-mail de ${capitalize(prof)} salvo.`
        : `${capitalize(prof)} continua cadastrado, sem e-mail.`,
    });
  };

  const handleAddProfessor = () => {
    const nomeBase = newProfNome.trim().replace(/\s+/g, ' ');
    const nome =
      newProfMateria &&
      normalizar(nomeBase.split(' ')[0] || '') !== normalizar(newProfMateria)
        ? `${newProfMateria} ${nomeBase}`
        : nomeBase;
    const email = newProfEmail.trim().toLowerCase();
    if (!nome) {
      setMessage({ type: 'erro', text: 'Informe o nome/disciplina do professor.' });
      return;
    }
    if (email && !emailValido(email)) {
      setMessage({ type: 'erro', text: 'Informe um e-mail válido ou deixe o campo vazio.' });
      return;
    }
    onUpdateEmailEntries(upsertProfessor(emailEntries, nome, email));
    setNewProfNome('');
    setNewProfEmail('');
    setNewProfMateria('');
    setAddOpen(false);
    setSearch('');
    setMessage({
      type: 'ok',
      text: `${capitalize(nome)} cadastrado nesta escola${email ? ' com e-mail' : ' (e-mail pode ser adicionado depois)'}.`,
    });
  };

  const handleRemoveCadastro = (prof: string) => {
    if ((profStats[prof]?.aulas.length || 0) > 0) return;
    if (!window.confirm(`Remover ${capitalize(prof)} do cadastro desta escola?`)) return;
    onUpdateEmailEntries(
      emailEntries.filter((entry) => normalizar(entry.nome) !== normalizar(prof))
    );
    setMessage({ type: 'ok', text: `${capitalize(prof)} removido do cadastro.` });
  };

  const openEditCadastro = (prof: string) => {
    if (!canEdit) {
      onRequestUnlock();
      return;
    }
    setEditingCadastro({
      nomeAntigo: prof,
      nome: prof,
      email: buscarEmailProf(normalizar(prof), emailMap) || '',
    });
  };

  const handleSaveCadastro = () => {
    if (!editingCadastro) return;
    const nome = editingCadastro.nome.trim().replace(/\s+/g, ' ');
    const email = editingCadastro.email.trim().toLowerCase();
    if (!nome) {
      setMessage({ type: 'erro', text: 'Informe o nome/disciplina do professor.' });
      return;
    }
    if (email && !emailValido(email)) {
      setMessage({ type: 'erro', text: 'Informe um e-mail válido ou deixe o campo vazio.' });
      return;
    }
    const jaExiste = todosProfessores.some(
      (prof) =>
        normalizar(prof) === normalizar(nome) &&
        normalizar(prof) !== normalizar(editingCadastro.nomeAntigo)
    );
    if (
      jaExiste &&
      !window.confirm(
        `${capitalize(nome)} já existe nesta escola. Unir os dois registros, incluindo as aulas da grade?`
      )
    ) {
      return;
    }
    const result = onRenameProfessor(editingCadastro.nomeAntigo, nome, email);
    setEditingCadastro(null);
    setSearch('');
    setMessage({
      type: 'ok',
      text: `${capitalize(nome)} atualizado${
        result.aulasAtualizadas
          ? `; ${result.aulasAtualizadas} aula(s) da grade acompanharam a edição`
          : ''
      }${result.merged ? '; registros unidos' : ''}.`,
    });
  };

  const handleBulkImport = () => {
    const result = parseListaProfessores(bulkText, emailEntries);
    if (!result.importados) {
      setMessage({
        type: 'erro',
        text: 'Nenhum professor foi reconhecido na lista. Use uma linha por professor, com nome e, se tiver, e-mail.',
      });
      return;
    }
    onUpdateEmailEntries(result.entries);
    setBulkText('');
    setBulkOpen(false);
    setSearch('');
    setMessage({
      type: 'ok',
      text: `${result.importados} professor(es) cadastrado(s)/atualizado(s) nesta escola${
        result.ignorados ? `; ${result.ignorados} linha(s) ignorada(s)` : ''
      }. Eles já aparecem na lista, mesmo sem aula na grade.`,
    });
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
            {todosProfessores.length} professores · {matchedCount} com email vinculado ·{' '}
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
            <>
              <button
                type="button"
                onClick={() => {
                  setAddOpen((prev) => !prev);
                  setBulkOpen(false);
                }}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 border border-blue-600 rounded-md hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Adicionar professor
              </button>
              <button
                type="button"
                onClick={() => {
                  setBulkOpen((prev) => !prev);
                  setAddOpen(false);
                }}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                Colar lista de professores
              </button>
            </>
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

      {message && (
        <div
          role="status"
          className={`px-3.5 py-2.5 rounded-md border text-sm ${
            message.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800 text-red-800 dark:text-red-300'
          }`}
        >
          {message.text}
        </div>
      )}

      {canEdit && addOpen && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Adicionar professor a esta escola
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            O e-mail é opcional. O professor aparece na lista mesmo antes de ter aula na grade.
          </p>
          <div className="grid gap-2 sm:grid-cols-[11rem_1fr_1fr_auto]">
            <select
              value={newProfMateria}
              onChange={(e) => setNewProfMateria(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600"
              aria-label="Matéria do professor"
            >
              <option value="">Matéria (opcional)</option>
              {materias.map((materia) => (
                <option key={materia.id} value={materia.sigla}>
                  {materia.sigla} — {materia.nome}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={newProfNome}
              onChange={(e) => setNewProfNome(e.target.value)}
              placeholder="Nome do professor, ex.: JORDAN"
              className="px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddProfessor();
              }}
            />
            <input
              type="email"
              value={newProfEmail}
              onChange={(e) => setNewProfEmail(e.target.value)}
              placeholder="professor@escola.edu.br (opcional)"
              className="px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600"
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddProfessor();
              }}
            />
            <button
              type="button"
              onClick={handleAddProfessor}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 cursor-pointer"
            >
              Cadastrar
            </button>
          </div>
        </div>
      )}

      {canEdit && bulkOpen && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Cadastrar professores em lote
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
            Cole uma linha por professor: nome e e-mail separados por Tab, vírgula ou ponto-e-vírgula. Também aceita só o nome; o e-mail pode ser completado depois. Os professores aparecem na lista mesmo sem aula na grade.
          </p>
          <textarea
            rows={5}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            placeholder={'MAT JORDAN\tjordan@escola.edu.br\nPORT GISELLA, gisella@escola.edu.br\nHIST MEL'}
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
              Cadastrar professores
            </button>
          </div>
        </div>
      )}

      {filteredProfs.length === 0 && (
        <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg px-5 py-10 text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            {search
              ? 'Nenhum professor corresponde à busca.'
              : 'Nenhum professor cadastrado nesta escola ainda.'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {canEdit
              ? 'Use “Adicionar professor” ou cole a lista de nomes/e-mails.'
              : 'Ative a edição para cadastrar professores.'}
          </p>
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

              <div className="grid grid-cols-5 gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => openEditCadastro(prof)}
                  className="inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5 shrink-0" />
                  <span>Editar</span>
                </button>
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
              {canEdit && totalAulas === 0 && (
                <button
                  type="button"
                  onClick={() => handleRemoveCadastro(prof)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-red-700 dark:text-red-300 hover:underline cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remover do cadastro
                </button>
              )}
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
                        onClick={() => openEditCadastro(prof)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors cursor-pointer"
                        title="Editar nome/disciplina e e-mail do professor"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Editar
                      </button>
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
                      {canEdit && (stat?.aulas.length || 0) === 0 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveCadastro(prof)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 dark:text-red-300 bg-white dark:bg-slate-800 border border-red-200 dark:border-red-800 rounded hover:bg-red-50 dark:hover:bg-red-950/60 transition-colors cursor-pointer"
                          title="Remover professor sem aulas do cadastro"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Remover
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {editingCadastro && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Editar registro do professor"
        >
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-lg p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Editar registro do professor
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Nome/disciplina e e-mail. Se o nome mudar, as aulas dele na grade acompanham.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingCadastro(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
                aria-label="Fechar edição"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nome / disciplina
                </span>
                <input
                  type="text"
                  value={editingCadastro.nome}
                  onChange={(e) =>
                    setEditingCadastro({ ...editingCadastro, nome: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600"
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveCadastro();
                    if (e.key === 'Escape') setEditingCadastro(null);
                  }}
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  E-mail (opcional)
                </span>
                <input
                  type="email"
                  value={editingCadastro.email}
                  onChange={(e) =>
                    setEditingCadastro({ ...editingCadastro, email: e.target.value })
                  }
                  placeholder="professor@escola.edu.br"
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveCadastro();
                    if (e.key === 'Escape') setEditingCadastro(null);
                  }}
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingCadastro(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveCadastro}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 cursor-pointer"
              >
                Salvar registro
              </button>
            </div>
          </div>
        </div>
      )}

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
