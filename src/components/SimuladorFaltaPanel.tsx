import React, { useMemo, useState } from 'react';
import { CalendarOff, CheckCircle2, UserX, Users } from 'lucide-react';
import { EscolaConfig, RegistroAula } from '../types/schedule';
import {
  nomeProfessorNorm,
  ProfessorLivre,
  simularFalta,
} from '../utils/faltaSubstituicao';
import { capitalize } from '../utils/scheduleParser';

interface SimuladorFaltaPanelProps {
  registros: RegistroAula[];
  /** Professores da escola ativa (grade + cadastro). */
  professores: string[];
  config: EscolaConfig;
  coresProf: Record<string, string>;
}

const LIVRES_VISIVEIS = 6;

function selosDoLivre(livre: ProfessorLivre): { texto: string; classe: string }[] {
  const selos: { texto: string; classe: string }[] = [];
  if (livre.janela) {
    selos.push({
      texto: 'Janela no dia',
      classe:
        'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
    });
  }
  if (livre.mesmaMateria) {
    selos.push({
      texto: 'Mesma matéria',
      classe:
        'bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800',
    });
  }
  if (livre.temAulaNoDia) {
    selos.push({
      texto:
        livre.aulasNoDia === 1
          ? '1 aula no dia'
          : `${livre.aulasNoDia} aulas no dia`,
      classe:
        'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700',
    });
  } else {
    selos.push({
      texto: 'Sem aula no dia',
      classe:
        'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800',
    });
  }
  return selos;
}

/**
 * Simulador de falta/substituição, no topo da aba Professores: é uma
 * consulta operacional sobre professores, então fica junto do cadastro —
 * sem aba nova disputando espaço no menu (principalmente no celular).
 * Somente leitura: funciona sem desbloquear a edição e não altera a
 * grade nem os cadastros.
 */
export const SimuladorFaltaPanel: React.FC<SimuladorFaltaPanelProps> = ({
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
  const [dia, setDia] = useState<string>(() => {
    const hoje = config.dias.find((d) => d.diaNum === new Date().getDay());
    return (hoje || config.dias[0])?.nome || '';
  });
  const [expandidos, setExpandidos] = useState<Set<string>>(new Set());

  const diaValido = config.dias.some((d) => d.nome === dia)
    ? dia
    : config.dias[0]?.nome || '';

  const simulacao = useMemo(
    () =>
      professor && diaValido
        ? simularFalta({
            registros,
            professores: professoresValidos,
            professor,
            dia: diaValido,
            config,
          })
        : null,
    [registros, professoresValidos, professor, diaValido, config]
  );

  const alternarExpandido = (horario: string) =>
    setExpandidos((prev) => {
      const next = new Set(prev);
      if (next.has(horario)) next.delete(horario);
      else next.add(horario);
      return next;
    });

  const selectClasse =
    'w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:border-blue-600 cursor-pointer';

  return (
    <section
      aria-label="Simulador de falta e substituição"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5 space-y-4"
    >
      <div className="flex items-start gap-3">
        <span className="inline-flex items-center justify-center w-9 h-9 rounded-md bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 shrink-0">
          <UserX className="w-4.5 h-4.5 text-blue-700 dark:text-blue-300" />
        </span>
        <div className="min-w-0">
          <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
            Simulador de falta / substituição
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Quem faltou e em que dia? Veja as aulas para cobrir e quem está
            livre em cada horário. É só uma simulação — a grade e os
            cadastros não são alterados.
          </p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-[1fr_14rem]">
        <label className="block">
          <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Professor que faltou
          </span>
          <select
            value={professor}
            onChange={(e) => setProfessor(e.target.value)}
            className={selectClasse}
            aria-label="Professor que faltou"
          >
            <option value="">Selecione o professor...</option>
            {professoresValidos.map((prof) => (
              <option key={prof} value={prof}>
                {capitalize(prof)}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Dia da falta
          </span>
          <select
            value={diaValido}
            onChange={(e) => setDia(e.target.value)}
            className={selectClasse}
            aria-label="Dia da falta"
          >
            {config.dias.map((d) => (
              <option key={d.id} value={d.nome}>
                {d.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {!simulacao && (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Selecione um professor para ver as aulas dele no dia e as opções
          de cobertura.
        </p>
      )}

      {simulacao && simulacao.totalAulas === 0 && (
        <div className="flex items-center gap-2.5 px-3.5 py-3 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-sm text-slate-700 dark:text-slate-200">
          <CalendarOff className="w-4 h-4 shrink-0 text-slate-400" />
          <span>
            <strong>{capitalize(simulacao.professor)}</strong> não tem aula
            na {simulacao.diaLabel.toLowerCase()} — nada para cobrir neste
            dia.
          </span>
        </div>
      )}

      {simulacao && simulacao.totalAulas > 0 && (
        <div className="space-y-3">
          <div className="px-3.5 py-3 rounded-md border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-sm text-blue-900 dark:text-blue-200 space-y-1">
            <p>
              <strong>{capitalize(simulacao.professor)}</strong> ·{' '}
              {simulacao.diaLabel} —{' '}
              {simulacao.totalAulas === 1
                ? '1 aula para cobrir'
                : `${simulacao.totalAulas} aulas para cobrir`}{' '}
              ({simulacao.horarios.map((h) => h.horario).join(', ')})
            </p>
            {simulacao.horarios.length > 1 &&
              (simulacao.cobremTodas.length > 0 ? (
                <p className="text-xs sm:text-sm">
                  <Users className="inline w-3.5 h-3.5 mr-1 -mt-0.5" />
                  Livres em todos os horários (cobertura única):{' '}
                  {simulacao.cobremTodas
                    .map((livre) => capitalize(livre.professor))
                    .join(' · ')}
                </p>
              ) : (
                <p className="text-xs sm:text-sm">
                  Ninguém está livre em todos os horários — a cobertura terá
                  de ser dividida entre professores.
                </p>
              ))}
          </div>

          {simulacao.horarios.map((horario) => {
            const expandido = expandidos.has(horario.horario);
            const livresVisiveis = expandido
              ? horario.livres
              : horario.livres.slice(0, LIVRES_VISIVEIS);
            return (
              <div
                key={horario.horario}
                className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
              >
                <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="font-semibold text-sm text-slate-900 dark:text-slate-100 tabular-nums">
                    {horario.horario} aula
                  </span>
                  {horario.faixa && (
                    <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {horario.faixa}
                    </span>
                  )}
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {horario.livres.length === 0
                      ? '· nenhum professor livre'
                      : horario.livres.length === 1
                        ? '· 1 professor livre'
                        : `· ${horario.livres.length} professores livres`}
                  </span>
                </div>

                <ul className="px-3.5 py-2.5 space-y-1 border-b border-slate-100 dark:border-slate-800">
                  {horario.aulas.map((aula) => (
                    <li
                      key={`${aula.turma}-${aula.rotulo}`}
                      className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-800 dark:text-slate-200"
                    >
                      <span className="font-semibold tabular-nums">
                        {aula.turma}
                      </span>
                      <span>{capitalize(aula.rotulo)}</span>
                      {aula.sala && (
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {aula.sala}
                        </span>
                      )}
                      {aula.blocoFixo && (
                        <span className="px-1.5 py-0.5 rounded text-[11px] font-medium border bg-violet-50 dark:bg-violet-950/60 text-violet-800 dark:text-violet-300 border-violet-200 dark:border-violet-800">
                          Bloco fixo
                        </span>
                      )}
                    </li>
                  ))}
                </ul>

                {horario.livres.length === 0 ? (
                  <p className="px-3.5 py-3 text-sm text-red-700 dark:text-red-300">
                    Todos os professores estão ocupados neste horário.
                  </p>
                ) : (
                  <>
                    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                      {livresVisiveis.map((livre, indice) => (
                        <li
                          key={livre.nomeNorm}
                          className={`px-3.5 py-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 ${
                            indice === 0
                              ? 'bg-emerald-50/70 dark:bg-emerald-950/30'
                              : ''
                          }`}
                        >
                          <span
                            className="w-3 h-3 rounded-sm shrink-0"
                            style={{
                              backgroundColor:
                                coresProf[livre.professor] || '#94a3b8',
                            }}
                          />
                          <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {capitalize(livre.professor)}
                          </span>
                          {indice === 0 && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-semibold border bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 border-emerald-300 dark:border-emerald-700">
                              <CheckCircle2 className="w-3 h-3" />
                              Sugestão
                            </span>
                          )}
                          {selosDoLivre(livre).map((selo) => (
                            <span
                              key={selo.texto}
                              className={`px-1.5 py-0.5 rounded text-[11px] font-medium border tabular-nums ${selo.classe}`}
                            >
                              {selo.texto}
                            </span>
                          ))}
                        </li>
                      ))}
                    </ul>
                    {horario.livres.length > LIVRES_VISIVEIS && (
                      <button
                        type="button"
                        onClick={() => alternarExpandido(horario.horario)}
                        className="w-full px-3.5 py-2 text-xs font-medium text-blue-700 dark:text-blue-300 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer text-left"
                      >
                        {expandido
                          ? 'Mostrar menos'
                          : `Ver todos os ${horario.livres.length} professores livres`}
                      </button>
                    )}
                  </>
                )}
              </div>
            );
          })}

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ordem da sugestão: janela no dia (já está na escola esperando),
            mesma matéria, horário vizinho de uma aula dele, quem já tem
            aula no dia e menos aulas no dia. Blocos fixos com professor
            citado (MU, GC, IC, pré-médio) ocupam; blocos coletivos
            (vivência, conexão, clube) não ocupam ninguém.
          </p>
        </div>
      )}
    </section>
  );
};
