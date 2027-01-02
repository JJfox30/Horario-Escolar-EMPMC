import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Pencil, Plus, Search, Trash2, Upload, X } from 'lucide-react';
import {
  EmailEntry,
  MateriaEntry,
  RegistroAula,
} from '../types/schedule';
import { normalizar } from '../utils/scheduleParser';
import {
  cleanSigla,
  parseListaMaterias,
  siglaDoProfessor,
  upsertMateria,
} from '../utils/materiasCadastro';

interface MateriasViewProps {
  materias: MateriaEntry[];
  registros: RegistroAula[];
  emailEntries: EmailEntry[];
  canEdit: boolean;
  onRequestUnlock: () => void;
  onUpdateMaterias: (materias: MateriaEntry[]) => void;
  onRenameMateria: (
    siglaAntiga: string,
    nomeNovo: string,
    siglaNova: string
  ) => { aulasAtualizadas: number; professoresAtualizados: number; merged: boolean };
  /** Busca vinda da auditoria de cadastros (nonce força reaplicar). */
  buscaExterna?: { texto: string; nonce: number } | null;
  /**
   * "Cadastrar matéria" vindo da auditoria: abre o formulário
   * pré-preenchido, sem salvar nada — quem confirma é o usuário.
   */
  novaMateriaExterna?: {
    sigla: string;
    nome?: string;
    nonce: number;
  } | null;
}

export const MateriasView: React.FC<MateriasViewProps> = ({
  materias,
  registros,
  emailEntries,
  canEdit,
  onRequestUnlock,
  onUpdateMaterias,
  onRenameMateria,
  buscaExterna,
  novaMateriaExterna,
}) => {
  const [search, setSearch] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [nome, setNome] = useState('');
  const [sigla, setSigla] = useState('');
  const [editing, setEditing] = useState<{
    siglaAntiga: string;
    nome: string;
    sigla: string;
  } | null>(null);
  const [message, setMessage] = useState<{
    type: 'ok' | 'erro';
    text: string;
  } | null>(null);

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

  const novaMateriaAplicada = useRef(0);
  useEffect(() => {
    if (
      !novaMateriaExterna ||
      novaMateriaExterna.nonce === novaMateriaAplicada.current
    ) {
      return;
    }
    novaMateriaAplicada.current = novaMateriaExterna.nonce;
    setSearch('');
    setBulkOpen(false);
    setAddOpen(true);
    setSigla(cleanSigla(novaMateriaExterna.sigla));
    setNome(novaMateriaExterna.nome || '');
    if (!canEdit) onRequestUnlock();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [novaMateriaExterna]);

  const stats = useMemo(() => {
    const map = new Map<string, { aulas: number; professores: Set<string> }>();
    materias.forEach((materia) =>
      map.set(normalizar(materia.sigla), { aulas: 0, professores: new Set() })
    );
    registros.forEach((registro) => {
      if (registro.tipo !== 'regular') return;
      const stat = map.get(normalizar(siglaDoProfessor(registro.professor)));
      if (!stat) return;
      stat.aulas += 1;
      stat.professores.add(registro.professor);
    });
    emailEntries.forEach((entry) => {
      const stat = map.get(normalizar(siglaDoProfessor(entry.nome)));
      if (stat) stat.professores.add(entry.nome);
    });
    return map;
  }, [materias, registros, emailEntries]);

  const filtered = useMemo(() => {
    const q = normalizar(search);
    if (!q) return materias;
    return materias.filter(
      (materia) =>
        normalizar(materia.nome).includes(q) ||
        normalizar(materia.sigla).includes(q)
    );
  }, [materias, search]);

  const requireEdit = () => {
    if (canEdit) return true;
    onRequestUnlock();
    return false;
  };

  const handleAdd = () => {
    const cleanNome = nome.trim().replace(/\s+/g, ' ');
    const cleanSiglaValue = cleanSigla(sigla);
    if (!cleanNome || !cleanSiglaValue) {
      setMessage({ type: 'erro', text: 'Informe o nome e a sigla da matéria.' });
      return;
    }
    const existed = materias.some(
      (materia) => normalizar(materia.sigla) === normalizar(cleanSiglaValue)
    );
    onUpdateMaterias(upsertMateria(materias, cleanNome, cleanSiglaValue));
    setNome('');
    setSigla('');
    setAddOpen(false);
    setSearch('');
    setMessage({
      type: 'ok',
      text: `${cleanNome} (${cleanSiglaValue}) ${existed ? 'atualizada' : 'cadastrada'} nesta escola.`,
    });
  };

  const handleBulk = () => {
    const result = parseListaMaterias(bulkText, materias);
    if (!result.importadas) {
      setMessage({
        type: 'erro',
        text: 'Nenhuma matéria foi reconhecida. Use uma linha por matéria, ex.: Matemática; MAT.',
      });
      return;
    }
    onUpdateMaterias(result.entries);
    setBulkText('');
    setBulkOpen(false);
    setSearch('');
    setMessage({
      type: 'ok',
      text: `${result.importadas} matéria(s) cadastrada(s)/atualizada(s)${
        result.ignoradas ? `; ${result.ignoradas} linha(s) ignorada(s)` : ''
      }.`,
    });
  };

  const handleSaveEdit = () => {
    if (!editing) return;
    const cleanNome = editing.nome.trim().replace(/\s+/g, ' ');
    const cleanSiglaValue = cleanSigla(editing.sigla);
    if (!cleanNome || !cleanSiglaValue) {
      setMessage({ type: 'erro', text: 'Informe o nome e a sigla da matéria.' });
      return;
    }
    const jaExiste = materias.some(
      (materia) =>
        normalizar(materia.sigla) === normalizar(cleanSiglaValue) &&
        normalizar(materia.sigla) !== normalizar(editing.siglaAntiga)
    );
    if (
      jaExiste &&
      !window.confirm(
        `A sigla ${cleanSiglaValue} já existe. Unir as duas matérias e atualizar aulas/professores?`
      )
    ) {
      return;
    }
    const result = onRenameMateria(editing.siglaAntiga, cleanNome, cleanSiglaValue);
    setEditing(null);
    setSearch('');
    setMessage({
      type: 'ok',
      text: `${cleanNome} (${cleanSiglaValue}) atualizada${
        result.aulasAtualizadas
          ? `; ${result.aulasAtualizadas} aula(s) acompanharam a sigla`
          : ''
      }${result.merged ? '; matérias unidas' : ''}.`,
    });
  };

  const handleRemove = (materia: MateriaEntry) => {
    const aulas = stats.get(normalizar(materia.sigla))?.aulas || 0;
    const aviso = aulas
      ? `Remover ${materia.nome} (${materia.sigla}) do cadastro? As ${aulas} aula(s) continuam na grade com o texto atual.`
      : `Remover ${materia.nome} (${materia.sigla}) do cadastro?`;
    if (!window.confirm(aviso)) return;
    onUpdateMaterias(
      materias.filter((item) => normalizar(item.sigla) !== normalizar(materia.sigla))
    );
    setMessage({ type: 'ok', text: `${materia.nome} removida do cadastro.` });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5">
        <div className="min-w-0">
          <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            Matérias desta escola
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {materias.length} matéria(s) cadastrada(s). A sigla é o prefixo usado na grade, ex.: MAT JORDAN.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <div className="relative flex-1 sm:flex-none min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar matéria ou sigla..."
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
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Adicionar matéria
              </button>
              <button
                type="button"
                onClick={() => {
                  setBulkOpen((prev) => !prev);
                  setAddOpen(false);
                }}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                Colar lista
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onRequestUnlock}
              className="px-4 py-2 text-sm font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded-md cursor-pointer"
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
            Adicionar matéria
          </h3>
          <div className="grid gap-2 sm:grid-cols-[1fr_10rem_auto]">
            <input
              type="text"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex.: Matemática"
              className="px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600"
              autoFocus
              onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
            />
            <input
              type="text"
              value={sigla}
              onChange={(e) => setSigla(e.target.value.toUpperCase())}
              placeholder="MAT"
              className="px-3 py-2 text-sm font-mono uppercase border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600"
              onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
            />
            <button
              type="button"
              onClick={handleAdd}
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
              Cadastrar matérias em lote
            </h3>
            <button
              type="button"
              onClick={() => setBulkOpen(false)}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              aria-label="Fechar lista"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Uma matéria por linha: <span className="font-mono">Matemática; MAT</span>,{' '}
            <span className="font-mono">PORT - Português</span> ou só o nome.
          </p>
          <textarea
            rows={6}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            placeholder={'Matemática; MAT\nPortuguês; PORT\nCiências; CIE\nHistória; HIST'}
            className="w-full p-3 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setBulkOpen(false)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-md cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleBulk}
              className="px-4 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 cursor-pointer"
            >
              Cadastrar matérias
            </button>
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg px-5 py-10 text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            {search ? 'Nenhuma matéria corresponde à busca.' : 'Nenhuma matéria cadastrada nesta escola ainda.'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {canEdit ? 'Use “Adicionar matéria” ou cole a lista.' : 'Ative a edição para cadastrar matérias.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((materia) => {
            const stat = stats.get(normalizar(materia.sigla));
            return (
              <div
                key={materia.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {materia.nome}
                    </div>
                    <div className="text-xs font-mono font-semibold text-blue-700 dark:text-blue-300">
                      {materia.sigla}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-300 tabular-nums shrink-0">
                    {stat?.aulas || 0} aula(s)
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 min-h-8">
                  {stat && stat.professores.size
                    ? Array.from(stat.professores).sort().join(' · ')
                    : 'Nenhum professor vinculado ainda.'}
                </p>
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (!requireEdit()) return;
                      setEditing({
                        siglaAntiga: materia.sigla,
                        nome: materia.nome,
                        sigla: materia.sigla,
                      });
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Editar
                  </button>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => handleRemove(materia)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remover
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Editar matéria"
        >
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-lg p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Editar matéria
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Se a sigla mudar, aulas e professores com esse prefixo acompanham.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
                aria-label="Fechar edição"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nome
                </span>
                <input
                  type="text"
                  value={editing.nome}
                  onChange={(e) => setEditing({ ...editing, nome: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600"
                  autoFocus
                  onKeyDown={(e) => e.key === 'Enter' && handleSaveEdit()}
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Sigla
                </span>
                <input
                  type="text"
                  value={editing.sigla}
                  onChange={(e) =>
                    setEditing({ ...editing, sigla: e.target.value.toUpperCase() })
                  }
                  className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600"
                  onKeyDown={(e) => e.key === 'Enter' && handleSaveEdit()}
                />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-md cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 cursor-pointer"
              >
                Salvar matéria
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
