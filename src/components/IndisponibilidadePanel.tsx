import React, { useMemo, useState } from 'react';
import { AlertTriangle, CalendarOff, Eraser, Lock } from 'lucide-react';
import {
  EscolaConfig,
  IndisponibilidadeProfessor,
  RegistroAula,
} from '../types/schedule';
import { nomeProfessorNorm } from '../utils/faltaSubstituicao';
import { ehRegistroFixo, professoresDaCelula } from '../utils/geradorHorario';
import {
  alternarDiaIndisponivel,
  alternarSlotIndisponivel,
  chaveSlotIndisponivel,
  conflitosFixosComIndisponibilidade,
  definirEvitarUltimoHorario,
  entradaDoProfessor,
  estaIndisponivel,
  limparIndisponibilidadeProfessor,
  resumoIndisponibilidades,
} from '../utils/indisponibilidade';
import { buildCellText, normalizar } from '../utils/scheduleParser';

interface IndisponibilidadePanelProps {
  config: EscolaConfig;
  registros: RegistroAula[];
  /** Professores da escola ativa (grade + cadastro). */
  professores: string[];
  indisponibilidades: IndisponibilidadeProfessor[];
  canEdit: boolean;
  onRequestUnlock: () => void;
  onChange: (lista: IndisponibilidadeProfessor[]) => void;
}

/**
 * Cadastro de indisponibilidade/preferências na aba Gerador, junto de
 * onde a restrição é usada: marca-se aqui e gera-se a prévia logo
 * abaixo, sem trocar de aba. Vale só para esta escola e entra no
 * backup JSON e na duplicação da escola.
 */
export const IndisponibilidadePanel: React.FC<
  IndisponibilidadePanelProps
> = ({
  config,
  registros,
  professores,
  indisponibilidades,
  canEdit,
  onRequestUnlock,
  onChange,
}) => {
  const professoresValidos = useMemo(
    () => professores.filter((prof) => nomeProfessorNorm(prof)),
    [professores]
  );
  const [professor, setProfessor] = useState('');
  const entrada = professor
    ? entradaDoProfessor(indisponibilidades, professor)
    : null;
  const resumo = resumoIndisponibilidades(indisponibilidades);
  const conflitosFixos = useMemo(
    () => conflitosFixosComIndisponibilidade(registros, indisponibilidades),
    [registros, indisponibilidades]
  );

  // Slots em que o professor selecionado já está num bloco fixo: marcar
  // indisponibilidade ali não move o bloco, só sinaliza o conflito.
  const slotsBlocoFixo = useMemo(() => {
    const slots = new Set<string>();
    if (!professor) return slots;
    const identidade = nomeProfessorNorm(professor);
    registros.forEach((registro) => {
      if (!ehRegistroFixo(registro)) return;
      const texto = buildCellText(
        registro.professor,
        registro.salaRef,
        registro.tipo,
        registro.textoOriginal
      );
      if (professoresDaCelula(texto).includes(identidade)) {
        slots.add(
          normalizar(chaveSlotIndisponivel(registro.dia, registro.horario))
        );
      }
    });
    return slots;
  }, [registros, professor]);

  const selecionarDaLista = (rotulo: string) => {
    const match = professoresValidos.find(
      (prof) => nomeProfessorNorm(prof) === nomeProfessorNorm(rotulo)
    );
    setProfessor(match || rotulo);
  };

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5 space-y-3">
      <h3 className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
        <CalendarOff className="w-5 h-5 text-blue-600 dark:text-blue-400" />
        Indisponibilidade e preferências
      </h3>
      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
        Marque os dias/horários em que cada professor <strong>não pode</strong>{' '}
        dar aula nesta escola: o gerador nunca aloca aula dele nesses
        horários (restrição dura). Bloco fixo que já cita o professor num
        horário marcado é sinalizado abaixo, sem ser movido. A preferência
        de evitar o último horário é suave: o gerador tenta, sem quebrar
        nenhuma restrição.
      </p>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
          {resumo.professores} professor(es) com marcação
        </span>
        <span className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
          {resumo.horariosMarcados} horário(s) indisponível(is)
        </span>
        <span className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
          {resumo.preferencias} preferência(s) de último horário
        </span>
        {!canEdit && (
          <button
            type="button"
            onClick={onRequestUnlock}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            Desbloquear edição para marcar
          </button>
        )}
      </div>

      {indisponibilidades.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {indisponibilidades.map((item) => (
            <button
              key={nomeProfessorNorm(item.professor)}
              type="button"
              onClick={() => selecionarDaLista(item.professor)}
              className={`px-2.5 py-1 rounded-full text-xs font-medium border cursor-pointer ${
                professor &&
                nomeProfessorNorm(professor) ===
                  nomeProfessorNorm(item.professor)
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
              }`}
            >
              {item.professor} · {item.slots.length} horário(s)
              {item.evitarUltimoHorario ? ' · evitar último' : ''}
            </button>
          ))}
        </div>
      )}

      {conflitosFixos.length > 0 && (
        <div className="text-sm text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-md px-3 py-2 space-y-1">
          <p className="font-semibold flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4" />
            Bloco fixo em horário indisponível ({conflitosFixos.length})
          </p>
          <ul className="list-disc pl-5">
            {conflitosFixos.map((c, i) => (
              <li key={i}>
                {c.professor}: “{c.texto}” no {c.turma}, {c.dia}, {c.horario}{' '}
                aula. O bloco fica onde está; edite o bloco na grade ou
                retire a marcação. Enquanto isso, a prévia não pode ser
                aplicada.
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm text-slate-700 dark:text-slate-200">
          <span className="block mb-1 font-medium">Professor</span>
          <select
            value={professor}
            onChange={(e) => setProfessor(e.target.value)}
            className="px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 max-w-full"
            aria-label="Professor para marcar indisponibilidade"
          >
            <option value="">Selecione um professor…</option>
            {professoresValidos.map((prof) => (
              <option key={prof} value={prof}>
                {prof}
              </option>
            ))}
          </select>
        </label>
        {professor && entrada && canEdit && (
          <button
            type="button"
            onClick={() =>
              onChange(
                limparIndisponibilidadeProfessor(indisponibilidades, professor)
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-red-700 dark:text-red-300 bg-white dark:bg-slate-800 border border-red-300 dark:border-red-800 rounded-md cursor-pointer"
          >
            <Eraser className="w-4 h-4" />
            Limpar marcações de {professor}
          </button>
        )}
      </div>

      {professor ? (
        <>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Toque num horário para marcar/desmarcar a indisponibilidade de{' '}
            <strong>{professor}</strong>; toque no nome do dia para o dia
            inteiro. Célula com selo “Bloco fixo” é horário em que ele já
            está num bloco fixo.
            {!canEdit && ' A edição está bloqueada: só consulta.'}
          </p>
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs sm:text-sm border-collapse">
              <thead>
                <tr>
                  <th className="border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5 text-left sticky left-0">
                    Horário
                  </th>
                  {config.dias.map((dia) => (
                    <th
                      key={dia.id}
                      className="border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-1 py-1"
                    >
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() =>
                          onChange(
                            alternarDiaIndisponivel(
                              indisponibilidades,
                              professor,
                              config,
                              dia.nome
                            )
                          )
                        }
                        className="w-full px-2 py-1 font-semibold text-slate-800 dark:text-slate-100 rounded hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-60 cursor-pointer disabled:cursor-default"
                        title={`Marcar/desmarcar ${dia.label} inteiro`}
                      >
                        {dia.label}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {config.horarios.map((horario) => (
                  <tr key={horario.id}>
                    <th className="border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5 text-left whitespace-nowrap sticky left-0">
                      {horario.rotulo}
                      <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400">
                        {horario.inicio}–{horario.fim}
                      </span>
                    </th>
                    {config.dias.map((dia) => {
                      const marcado = estaIndisponivel(
                        indisponibilidades,
                        professor,
                        dia.nome,
                        horario.rotulo
                      );
                      const blocoFixo = slotsBlocoFixo.has(
                        normalizar(
                          chaveSlotIndisponivel(dia.nome, horario.rotulo)
                        )
                      );
                      return (
                        <td
                          key={dia.id}
                          className="border border-slate-200 dark:border-slate-700 p-1"
                        >
                          <button
                            type="button"
                            disabled={!canEdit}
                            aria-pressed={marcado}
                            aria-label={`${professor} indisponível ${dia.label}, ${horario.rotulo} aula`}
                            onClick={() =>
                              onChange(
                                alternarSlotIndisponivel(
                                  indisponibilidades,
                                  professor,
                                  dia.nome,
                                  horario.rotulo
                                )
                              )
                            }
                            className={`w-full min-h-10 px-1 py-1.5 rounded-md text-xs font-medium cursor-pointer disabled:cursor-default ${
                              marcado
                                ? 'bg-red-600 text-white hover:bg-red-700'
                                : 'bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'
                            }`}
                          >
                            {marcado ? 'Indisponível' : 'Livre'}
                            {blocoFixo && (
                              <span
                                className={`block text-[10px] font-semibold uppercase tracking-wide ${
                                  marcado
                                    ? 'text-red-100'
                                    : 'text-violet-700 dark:text-violet-300'
                                }`}
                              >
                                Bloco fixo
                              </span>
                            )}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(entrada?.evitarUltimoHorario)}
              disabled={!canEdit}
              onChange={(e) =>
                onChange(
                  definirEvitarUltimoHorario(
                    indisponibilidades,
                    professor,
                    e.target.checked
                  )
                )
              }
              className="mt-0.5 w-4 h-4"
            />
            <span>
              Preferência suave: evitar o último horário (
              {config.horarios[config.horarios.length - 1]?.rotulo}) para{' '}
              {professor}. O gerador tenta atender sem quebrar nenhuma
              restrição dura; se não der, ele relata quantas aulas ficaram
              no último horário.
            </span>
          </label>
        </>
      ) : (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Selecione um professor para ver e marcar os horários dele.
        </p>
      )}
    </section>
  );
};
