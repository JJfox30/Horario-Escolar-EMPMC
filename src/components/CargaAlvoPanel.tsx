import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eraser,
  Lock,
  Plus,
  Target,
  Trash2,
} from 'lucide-react';
import {
  CargaAlvoEntry,
  EscolaConfig,
  IndisponibilidadeProfessor,
  MateriaEntry,
  RegistroAula,
} from '../types/schedule';
import {
  atualizarEntradaCargaAlvo,
  cargaAlvoId,
  importarCargaAtual,
  professorDerivadoDaMateria,
  professoresDaMateria,
  removerEntradaCargaAlvo,
  resumoCargaAlvo,
  sanitizeCargaAlvo,
  validarCargaAlvo,
} from '../utils/cargaAlvo';
import { normalizar } from '../utils/scheduleParser';
import { ConfirmModal } from './ConfirmModal';

interface CargaAlvoPanelProps {
  config: EscolaConfig;
  registros: RegistroAula[];
  materias: MateriaEntry[];
  /** Professores da escola ativa (grade + cadastro). */
  professores: string[];
  indisponibilidades: IndisponibilidadeProfessor[];
  cargaAlvo: CargaAlvoEntry[];
  canEdit: boolean;
  onRequestUnlock: () => void;
  onChange: (lista: CargaAlvoEntry[]) => void;
}

const inputClass =
  'w-full min-w-0 px-2 py-1.5 text-sm border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 disabled:opacity-60';
const smallButtonClass =
  'inline-flex items-center gap-1.5 px-2.5 py-1.5 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer';

/**
 * Cadastro da carga-alvo na aba Gerador, junto de onde ela é usada:
 * aulas/semana por matéria × turma, com professor responsável (derivado
 * quando só há um da matéria), sala temática e pares geminados. Vale só
 * para esta escola e entra no backup JSON e na duplicação. A validação
 * de consistência aparece aqui antes de gerar e nunca trava a consulta.
 */
export const CargaAlvoPanel: React.FC<CargaAlvoPanelProps> = ({
  config,
  registros,
  materias,
  professores,
  indisponibilidades,
  cargaAlvo,
  canEdit,
  onRequestUnlock,
  onChange,
}) => {
  const [confirmandoImportar, setConfirmandoImportar] = useState(false);
  const [confirmandoLimpar, setConfirmandoLimpar] = useState(false);
  const resumo = resumoCargaAlvo(cargaAlvo);
  const problemas = useMemo(
    () =>
      validarCargaAlvo({
        config,
        registros,
        cargaAlvo,
        materias,
        indisponibilidades,
      }),
    [config, registros, cargaAlvo, materias, indisponibilidades]
  );
  const erros = problemas.filter((p) => p.severidade === 'erro');
  const avisos = problemas.filter((p) => p.severidade === 'aviso');

  const ordemTurma = useMemo(
    () => new Map(config.turmas.map((t, i) => [normalizar(t.nome), i])),
    [config]
  );
  const linhas = useMemo(
    () =>
      [...cargaAlvo].sort(
        (a, b) =>
          (ordemTurma.get(normalizar(a.turma)) ?? 999) -
            (ordemTurma.get(normalizar(b.turma)) ?? 999) ||
          a.sigla.localeCompare(b.sigla, 'pt-BR') ||
          a.professor.localeCompare(b.professor, 'pt-BR')
      ),
    [cargaAlvo, ordemTurma]
  );

  const importar = () => {
    onChange(importarCargaAtual(config, registros));
    setConfirmandoImportar(false);
  };

  const adicionar = () => {
    // Primeira combinação turma × matéria ainda sem linha, para a linha
    // nova não nascer fundida com uma existente.
    let turma = config.turmas[0]?.nome || '';
    let sigla = materias[0]?.sigla || '';
    outer: for (const t of config.turmas) {
      for (const m of materias) {
        const existe = cargaAlvo.some(
          (e) =>
            normalizar(e.turma) === normalizar(t.nome) &&
            normalizar(e.sigla) === normalizar(m.sigla)
        );
        if (!existe) {
          turma = t.nome;
          sigla = m.sigla;
          break outer;
        }
      }
    }
    if (!turma || !sigla) return;
    const professor = professorDerivadoDaMateria(sigla, professores);
    onChange(
      sanitizeCargaAlvo(
        [
          ...cargaAlvo,
          {
            id: `${cargaAlvoId({ turma, sigla, professor })}-${Date.now()}`,
            turma,
            sigla,
            professor,
            aulasSemana: 1,
            geminadas: 0,
            sala: '',
          },
        ],
        config
      )
    );
  };

  const atualizar = (entry: CargaAlvoEntry, patch: Partial<CargaAlvoEntry>) => {
    // Trocar a matéria sem professor (ou com professor da matéria
    // anterior) deriva o único professor da nova matéria, se houver.
    if (patch.sigla && patch.sigla !== entry.sigla) {
      const daNova = professoresDaMateria(patch.sigla, professores);
      const atualEhDaNova = daNova.some(
        (prof) => normalizar(prof) === normalizar(entry.professor)
      );
      if (!atualEhDaNova) {
        patch = {
          ...patch,
          professor: professorDerivadoDaMateria(patch.sigla, professores),
        };
      }
    }
    onChange(atualizarEntradaCargaAlvo(cargaAlvo, entry.id, patch, config));
  };

  return (
    <section
      id="carga-alvo-panel"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5 space-y-3 scroll-mt-24"
    >
      <h3 className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
        <Target className="w-5 h-5 text-blue-600 dark:text-blue-400" />
        Carga-alvo por matéria × turma
      </h3>
      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
        Cadastre quantas <strong>aulas por semana</strong> cada matéria tem
        em cada turma e quem é o professor responsável. Na fonte{' '}
        <strong>Carga-alvo</strong>, o gerador monta a grade a partir deste
        cadastro — respeitando blocos fixos, indisponibilidades, salas e
        aulas geminadas. Comece importando a carga atual e ajuste o que
        mudar no ano que vem. Linhas repetidas (mesma turma, matéria e
        professor) são somadas numa só.
      </p>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
          {resumo.totalAulas} aulas/semana em {resumo.linhas} linha(s)
        </span>
        <span className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
          {resumo.turmas} turma(s) com carga
        </span>
        {resumo.semProfessor > 0 && (
          <span className="px-2.5 py-1 rounded-md bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-200">
            {resumo.semProfessor} linha(s) sem professor
          </span>
        )}
        {!canEdit && (
          <button
            type="button"
            onClick={onRequestUnlock}
            className={smallButtonClass}
          >
            <Lock className="w-3.5 h-3.5" />
            Desbloquear edição para cadastrar
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!canEdit}
          onClick={() =>
            cargaAlvo.length ? setConfirmandoImportar(true) : importar()
          }
          className={smallButtonClass}
        >
          <Download className="w-4 h-4" />
          Importar carga atual
        </button>
        <button
          type="button"
          disabled={!canEdit || !config.turmas.length || !materias.length}
          onClick={adicionar}
          className={smallButtonClass}
        >
          <Plus className="w-4 h-4" />
          Adicionar linha
        </button>
        {cargaAlvo.length > 0 && (
          <button
            type="button"
            disabled={!canEdit}
            onClick={() => setConfirmandoLimpar(true)}
            className={smallButtonClass}
          >
            <Eraser className="w-4 h-4" />
            Limpar carga-alvo
          </button>
        )}
      </div>
      {!materias.length && (
        <p className="text-sm text-amber-700 dark:text-amber-300">
          Cadastre as matérias na aba Matérias para montar a carga-alvo.
        </p>
      )}

      {linhas.length > 0 && (
        <div className="overflow-x-auto">
          <table className="min-w-[46rem] w-full text-sm border-collapse">
            <thead>
              <tr className="text-left text-slate-500 dark:text-slate-400">
                <th className="px-2 py-1.5 font-medium">Turma</th>
                <th className="px-2 py-1.5 font-medium">Matéria</th>
                <th className="px-2 py-1.5 font-medium">Professor</th>
                <th className="px-2 py-1.5 font-medium">Aulas/sem.</th>
                <th className="px-2 py-1.5 font-medium">Geminadas</th>
                <th className="px-2 py-1.5 font-medium">Sala</th>
                <th className="px-2 py-1.5 font-medium">
                  <span className="sr-only">Remover</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((entry) => {
                const daMateria = professoresDaMateria(
                  entry.sigla,
                  professores
                );
                const outros = professores.filter(
                  (prof) =>
                    !daMateria.some(
                      (p) => normalizar(p) === normalizar(prof)
                    )
                );
                const professorForaDaLista =
                  entry.professor &&
                  !professores.some(
                    (prof) =>
                      normalizar(prof) === normalizar(entry.professor)
                  );
                return (
                  <tr
                    key={entry.id}
                    className="border-t border-slate-100 dark:border-slate-800"
                  >
                    <td className="px-2 py-1.5 w-24">
                      <select
                        value={entry.turma}
                        disabled={!canEdit}
                        onChange={(e) =>
                          atualizar(entry, { turma: e.target.value })
                        }
                        className={inputClass}
                        aria-label={`Turma de ${entry.sigla}`}
                      >
                        {!config.turmas.some(
                          (t) => normalizar(t.nome) === normalizar(entry.turma)
                        ) && <option value={entry.turma}>{entry.turma}</option>}
                        {config.turmas.map((turma) => (
                          <option key={turma.id} value={turma.nome}>
                            {turma.nome}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-1.5 w-40">
                      <select
                        value={entry.sigla}
                        disabled={!canEdit}
                        onChange={(e) =>
                          atualizar(entry, { sigla: e.target.value })
                        }
                        className={inputClass}
                        aria-label={`Matéria no ${entry.turma}`}
                      >
                        {!materias.some(
                          (m) => normalizar(m.sigla) === normalizar(entry.sigla)
                        ) && (
                          <option value={entry.sigla}>{entry.sigla}</option>
                        )}
                        {materias.map((materia) => (
                          <option key={materia.id} value={materia.sigla}>
                            {materia.nome} ({materia.sigla})
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-1.5 w-48">
                      <select
                        value={entry.professor}
                        disabled={!canEdit}
                        onChange={(e) =>
                          atualizar(entry, { professor: e.target.value })
                        }
                        className={inputClass}
                        aria-label={`Professor de ${entry.sigla} no ${entry.turma}`}
                      >
                        <option value="">— sem professor —</option>
                        {professorForaDaLista && (
                          <option value={entry.professor}>
                            {entry.professor}
                          </option>
                        )}
                        {daMateria.length > 0 && (
                          <optgroup label={`Professores de ${entry.sigla}`}>
                            {daMateria.map((prof) => (
                              <option key={prof} value={prof}>
                                {prof}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {outros.length > 0 && (
                          <optgroup label="Outros professores">
                            {outros.map((prof) => (
                              <option key={prof} value={prof}>
                                {prof}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                    </td>
                    <td className="px-2 py-1.5 w-24">
                      <input
                        type="number"
                        min={0}
                        max={70}
                        step={1}
                        value={entry.aulasSemana}
                        disabled={!canEdit}
                        onChange={(e) =>
                          atualizar(entry, {
                            aulasSemana: parseInt(e.target.value, 10) || 0,
                          })
                        }
                        className={inputClass}
                        aria-label={`Aulas por semana de ${entry.sigla} no ${entry.turma}`}
                      />
                    </td>
                    <td className="px-2 py-1.5 w-24">
                      <input
                        type="number"
                        min={0}
                        max={35}
                        step={1}
                        value={entry.geminadas}
                        disabled={!canEdit}
                        onChange={(e) =>
                          atualizar(entry, {
                            geminadas: parseInt(e.target.value, 10) || 0,
                          })
                        }
                        className={inputClass}
                        aria-label={`Pares geminados de ${entry.sigla} no ${entry.turma}`}
                      />
                    </td>
                    <td className="px-2 py-1.5 w-44">
                      <input
                        type="text"
                        value={entry.sala}
                        disabled={!canEdit}
                        onChange={(e) =>
                          atualizar(entry, { sala: e.target.value })
                        }
                        placeholder="Sem sala fixa"
                        className={inputClass}
                        aria-label={`Sala de ${entry.sigla} no ${entry.turma}`}
                      />
                    </td>
                    <td className="px-2 py-1.5 w-10">
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() =>
                          onChange(
                            removerEntradaCargaAlvo(cargaAlvo, entry.id)
                          )
                        }
                        className="p-1.5 text-slate-500 hover:text-red-600 disabled:opacity-40 cursor-pointer"
                        aria-label={`Remover ${entry.sigla} do ${entry.turma}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {problemas.length === 0 ? (
        <p className="text-sm text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4" />
          Carga-alvo consistente: cada turma fecha os horários livres e
          nenhum professor passa dos horários disponíveis.
        </p>
      ) : (
        <div className="space-y-2">
          {erros.length > 0 && (
            <div className="text-sm text-red-800 dark:text-red-200 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-md px-3 py-2 space-y-1">
              <p className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" />
                Inconsistências da carga-alvo ({erros.length})
              </p>
              <ul className="list-disc pl-5">
                {erros.map((problema, i) => (
                  <li key={i}>{problema.mensagem}</li>
                ))}
              </ul>
            </div>
          )}
          {avisos.length > 0 && (
            <div className="text-sm text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-md px-3 py-2 space-y-1">
              <p className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" />
                Avisos da carga-alvo ({avisos.length})
              </p>
              <ul className="list-disc pl-5">
                {avisos.map((problema, i) => (
                  <li key={i}>{problema.mensagem}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <ConfirmModal
        open={confirmandoImportar}
        title="Importar a carga atual?"
        description="A carga-alvo cadastrada será substituída pela carga contada da grade atual desta escola (matéria, turma, professor, aulas/semana, geminadas e sala). A grade atual não muda."
        confirmLabel="Importar carga atual"
        variant="danger"
        onConfirm={importar}
        onCancel={() => setConfirmandoImportar(false)}
      />
      <ConfirmModal
        open={confirmandoLimpar}
        title="Limpar a carga-alvo?"
        description="Todas as linhas de matéria × turma desta escola serão apagadas. A grade atual e os demais cadastros não mudam."
        confirmLabel="Limpar carga-alvo"
        variant="danger"
        onConfirm={() => {
          onChange([]);
          setConfirmandoLimpar(false);
        }}
        onCancel={() => setConfirmandoLimpar(false)}
      />
    </section>
  );
};
