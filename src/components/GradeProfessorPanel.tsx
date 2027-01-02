import React, { useMemo, useState } from 'react';
import { CalendarDays, CalendarOff } from 'lucide-react';
import { EscolaConfig, RegistroAula } from '../types/schedule';
import { nomeProfessorNorm } from '../utils/faltaSubstituicao';
import {
  CelulaGradeProfessor,
  montarGradeProfessor,
} from '../utils/gradeProfessor';
import { capitalize } from '../utils/scheduleParser';

interface GradeProfessorPanelProps {
  registros: RegistroAula[];
  /** Professores da escola ativa (grade + cadastro). */
  professores: string[];
  config: EscolaConfig;
  coresProf: Record<string, string>;
}

function plural(quantidade: number, singular: string, pluralTexto: string) {
  return quantidade === 1 ? `1 ${singular}` : `${quantidade} ${pluralTexto}`;
}

const Celula: React.FC<{ celula: CelulaGradeProfessor; cor: string }> = ({
  celula,
  cor,
}) => {
  if (celula.estado === 'janela') {
    return (
      <td className="border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 px-2 py-2 align-top">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
          Janela
        </span>
        <span className="sr-only">
          {` — ${celula.diaLabel}, ${celula.horario} aula: horário livre entre aulas`}
        </span>
      </td>
    );
  }
  if (celula.estado === 'livre') {
    return (
      <td className="border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 px-2 py-2 align-top text-slate-300 dark:text-slate-700">
        <span aria-hidden="true">—</span>
        <span className="sr-only">
          {`${celula.diaLabel}, ${celula.horario} aula: livre`}
        </span>
      </td>
    );
  }
  return (
    <td className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2 py-2 align-top">
      <ul className="space-y-1.5">
        {celula.aulas.map((aula, indice) => (
          <li
            key={`${aula.turma}-${aula.rotulo}-${indice}`}
            className={indice > 0 ? 'border-t border-dashed border-slate-200 dark:border-slate-700 pt-1.5' : ''}
          >
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
              <span
                className="w-2.5 h-2.5 rounded-sm shrink-0"
                style={{ backgroundColor: cor }}
                aria-hidden="true"
              />
              <span className="font-semibold text-sm text-slate-900 dark:text-slate-100 tabular-nums">
                {aula.turma || '—'}
              </span>
              {aula.materia && (
                <span className="px-1.5 py-0.5 rounded text-[11px] font-semibold border bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800">
                  {aula.materia}
                </span>
              )}
              {aula.blocoFixo && (
                <span className="px-1.5 py-0.5 rounded text-[11px] font-medium border bg-violet-50 dark:bg-violet-950/60 text-violet-800 dark:text-violet-300 border-violet-200 dark:border-violet-800">
                  Bloco fixo
                </span>
              )}
            </div>
            {aula.blocoFixo && (
              <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 break-words">
                {capitalize(aula.rotulo)}
              </div>
            )}
            {aula.sala && (
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 break-words">
                {aula.sala}
              </div>
            )}
          </li>
        ))}
      </ul>
    </td>
  );
};

/**
 * Grade semanal por professor, na aba Professores junto do simulador de
 * falta: é consulta sobre um professor, sem aba nova no menu.
 * Somente leitura — funciona sem desbloquear a edição e usa os dias,
 * horários e registros da escola ativa (multi-escola).
 */
export const GradeProfessorPanel: React.FC<GradeProfessorPanelProps> = ({
  registros,
  professores,
  config,
  coresProf,
}) => {
  const professoresValidos = useMemo(
    () => professores.filter((prof) => nomeProfessorNorm(prof)),
    [professores]
  );
  const [professor, setProfessor] = useState('');

  const grade = useMemo(
    () =>
      professor
        ? montarGradeProfessor({ registros, professor, config })
        : null,
    [registros, professor, config]
  );
  const cor = professor ? coresProf[professor] || '#1a73e8' : '#1a73e8';

  const resumoClasse =
    'rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 px-3 py-2.5';
  const rotuloResumoClasse =
    'text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400';
  const valorResumoClasse =
    'text-base sm:text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5';

  return (
    <section
      aria-label="Grade semanal por professor"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5 space-y-4"
    >
      <div className="flex items-start gap-3">
        <span className="inline-flex items-center justify-center w-9 h-9 rounded-md bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 shrink-0">
          <CalendarDays className="w-4.5 h-4.5 text-blue-700 dark:text-blue-300" />
        </span>
        <div className="min-w-0">
          <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
            Grade semanal por professor
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            A semana de um professor na escola ativa
            {config.nomeEscola.trim() ? ` (${config.nomeEscola.trim()})` : ''}:
            turma, matéria e sala por horário, com as janelas destacadas.
            Somente leitura — nada é alterado.
          </p>
        </div>
      </div>

      <label className="block max-w-xl">
        <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
          Professor
        </span>
        <select
          value={professor}
          onChange={(e) => setProfessor(e.target.value)}
          className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600 cursor-pointer"
          aria-label="Professor da grade semanal"
        >
          <option value="">Selecione o professor...</option>
          {professoresValidos.map((prof) => (
            <option key={prof} value={prof}>
              {capitalize(prof)}
            </option>
          ))}
        </select>
      </label>

      {!grade && (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Selecione um professor para ver a grade semanal dele, os dias
          trabalhados e a carga por dia.
        </p>
      )}

      {grade && grade.totalAulas === 0 && (
        <div className="flex items-center gap-2.5 px-3.5 py-3 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-sm text-slate-700 dark:text-slate-200">
          <CalendarOff className="w-4 h-4 shrink-0 text-slate-400" />
          <span>
            <strong>{capitalize(grade.professor)}</strong> não tem aula na
            grade desta escola — carga semanal zero e nenhum dia trabalhado.
          </span>
        </div>
      )}

      {grade && grade.totalAulas > 0 && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className={resumoClasse}>
              <div className={rotuloResumoClasse}>Carga semanal</div>
              <div className={valorResumoClasse}>
                {plural(grade.totalAulas, 'aula', 'aulas')}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {plural(grade.aulasRegulares, 'regular', 'regulares')}
                {grade.blocosFixos > 0 &&
                  ` + ${plural(grade.blocosFixos, 'bloco fixo', 'blocos fixos')}`}
              </div>
            </div>
            <div className={resumoClasse}>
              <div className={rotuloResumoClasse}>Dias trabalhados</div>
              <div className={valorResumoClasse}>
                {plural(grade.diasTrabalhados.length, 'dia', 'dias')}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {grade.diasTrabalhados.join(' · ')}
                {grade.diasLivres.length > 0 &&
                  ` — livre: ${grade.diasLivres.join(' · ')}`}
              </div>
            </div>
            <div className={resumoClasse}>
              <div className={rotuloResumoClasse}>Janelas na semana</div>
              <div className={valorResumoClasse}>
                {plural(grade.totalJanelas, 'janela', 'janelas')}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Horário vazio entre aulas do mesmo dia
              </div>
            </div>
            <div className={resumoClasse}>
              <div className={rotuloResumoClasse}>Carga por dia</div>
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {grade.resumoPorDia.map((resumo) => (
                  <span
                    key={resumo.dia}
                    className={`px-2 py-0.5 rounded text-xs font-mono tabular-nums border ${
                      resumo.trabalha
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                        : 'bg-white dark:bg-slate-900 text-slate-400 dark:text-slate-500 border-dashed border-slate-300 dark:border-slate-700'
                    }`}
                  >
                    {resumo.diaLabel.slice(0, 3)}: <strong>{resumo.carga}</strong>
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full min-w-[42rem] border-collapse text-sm">
              <caption className="sr-only">
                {`Grade semanal de ${capitalize(grade.professor)}: dias da semana por horário, com turma, matéria, sala e janelas`}
              </caption>
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-950/60 text-left">
                  <th
                    scope="col"
                    className="sticky left-0 z-10 border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap"
                  >
                    Horário
                  </th>
                  {grade.resumoPorDia.map((resumo) => (
                    <th
                      key={resumo.dia}
                      scope="col"
                      className="border border-slate-200 dark:border-slate-800 px-2.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      {resumo.diaLabel}
                      <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400 tabular-nums">
                        {resumo.trabalha
                          ? `${plural(resumo.carga, 'aula', 'aulas')}${
                              resumo.janelas.length
                                ? ` · ${plural(resumo.janelas.length, 'janela', 'janelas')}`
                                : ''
                            }`
                          : 'livre'}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {grade.linhas.map((linha) => (
                  <tr key={linha.horario}>
                    <th
                      scope="row"
                      className="sticky left-0 z-10 border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-left align-top whitespace-nowrap"
                    >
                      <span className="font-semibold text-sm text-slate-900 dark:text-slate-100 tabular-nums">
                        {linha.horario}
                      </span>
                      {linha.faixa && (
                        <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400 tabular-nums">
                          {linha.faixa}
                        </span>
                      )}
                    </th>
                    {linha.celulas.map((celula) => (
                      <Celula
                        key={`${celula.dia}-${celula.horario}`}
                        celula={celula}
                        cor={cor}
                      />
                    ))}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 dark:bg-slate-950/60">
                  <th
                    scope="row"
                    className="sticky left-0 z-10 border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-left text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap"
                  >
                    Carga do dia
                  </th>
                  {grade.resumoPorDia.map((resumo) => (
                    <td
                      key={resumo.dia}
                      className="border border-slate-200 dark:border-slate-800 px-2.5 py-2 text-xs text-slate-700 dark:text-slate-200 tabular-nums"
                    >
                      <strong>{resumo.carga}</strong>
                      {resumo.primeiroHorario && resumo.ultimoHorario && (
                        <span className="text-slate-500 dark:text-slate-400">
                          {` · ${resumo.primeiroHorario}–${resumo.ultimoHorario}`}
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Blocos fixos com o professor citado (MU, GC, IC, pré-médio)
            entram na grade e na carga; blocos coletivos (vivência, conexão,
            clube) não ocupam ninguém e ficam de fora. Janela é o horário
            vazio entre a primeira e a última aula dele no dia.
          </p>
        </div>
      )}
    </section>
  );
};
