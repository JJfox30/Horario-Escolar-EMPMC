import React, { useState } from 'react';
import {
  ArrowRight,
  BadgeHelp,
  BookOpen,
  BookX,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  DoorOpen,
  GraduationCap,
  Scale,
  ShieldCheck,
  UserMinus,
  UserX,
  Users,
} from 'lucide-react';
import { EscolaConfig, RegistroAula } from '../types/schedule';
import {
  AcaoAuditoria,
  ResultadoAuditoria,
  TipoProblemaAuditoria,
} from '../utils/auditoriaCadastros';
import { capitalize, getLabelDia } from '../utils/scheduleParser';

const ICONES: Record<TipoProblemaAuditoria, React.FC<{ className?: string }>> = {
  'professor-nao-cadastrado': UserX,
  'materia-sem-cadastro': BookX,
  'materia-sem-professor': Users,
  'professor-sem-aula': UserMinus,
  'turma-sem-materia-esperada': GraduationCap,
  'carga-divergente': Scale,
  'sigla-desconhecida': BadgeHelp,
  'sala-nao-cadastrada': DoorOpen,
};

interface AuditoriaCadastrosPanelProps {
  resultado: ResultadoAuditoria;
  config: EscolaConfig;
  nomeEscola: string;
  onAcao: (acao: AcaoAuditoria) => void;
}

/**
 * Painel da auditoria de cadastros da escola ativa. Somente leitura:
 * agrupa as divergências por tipo, com contagens, e cada item leva ao
 * lugar da correção (aba/cadastro pré-preenchido/célula). Nada é
 * corrigido nem salvo a partir daqui.
 */
export const AuditoriaCadastrosPanel: React.FC<AuditoriaCadastrosPanelProps> = ({
  resultado,
  config,
  nomeEscola,
  onAcao,
}) => {
  const { grupos, total, limpo, resumo } = resultado;
  const [fechados, setFechados] = useState<Set<TipoProblemaAuditoria>>(
    new Set()
  );
  const alternar = (tipo: TipoProblemaAuditoria) =>
    setFechados((prev) => {
      const next = new Set(prev);
      if (next.has(tipo)) next.delete(tipo);
      else next.add(tipo);
      return next;
    });

  const abrirCelula = (registro: RegistroAula) =>
    onAcao({ rotulo: 'Ver célula', aba: 'grade', registro });

  return (
    <div className="space-y-5">
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5 space-y-4">
        <div className="flex items-start gap-2.5">
          {limpo ? (
            <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <ClipboardCheck className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          )}
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
              Auditoria de cadastros — {nomeEscola}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Cruza a grade com os cadastros de professores e matérias
              {resumo.cargaAlvoVerificada
                ? ' e com a carga-alvo do Gerador'
                : ''}
              . É só leitura: nada é corrigido automaticamente — cada item
              leva você ao lugar da correção.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
              {resumo.aulasRegulares} aulas regulares ·{' '}
              {resumo.professoresNaGrade} professores na grade ·{' '}
              {resumo.professoresCadastrados} cadastrados ·{' '}
              {resumo.materiasCadastradas} matérias cadastradas ·{' '}
              {resumo.siglasNaGrade} siglas na grade
              {resumo.cargaAlvoVerificada
                ? ` · ${resumo.linhasCargaAlvo} linhas de carga-alvo`
                : ''}
            </p>
          </div>
          <span
            className={`ml-auto shrink-0 px-2.5 py-1 rounded-full text-xs font-bold tabular-nums ${
              limpo
                ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200'
                : 'bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200'
            }`}
          >
            {limpo ? 'Tudo certo' : `${total} ${total === 1 ? 'item' : 'itens'}`}
          </span>
        </div>

        {/* Contagem por tipo (inclui os zerados) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {grupos.map((grupo) => {
            const Icone = ICONES[grupo.tipo];
            const n = grupo.itens.length;
            return (
              <div
                key={grupo.tipo}
                className={`p-3 rounded-lg border ${
                  n === 0
                    ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/25'
                    : 'border-amber-200 dark:border-amber-900/70 bg-amber-50/60 dark:bg-amber-950/25'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                  <Icone
                    className={`w-3.5 h-3.5 shrink-0 ${
                      n === 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  />
                  <span className="leading-tight">{grupo.titulo}</span>
                </div>
                <div
                  className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${
                    n === 0
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {n}
                </div>
              </div>
            );
          })}
        </div>

        {(!resumo.cargaAlvoVerificada || !resumo.salasVerificadas) && (
          <ul className="text-xs text-slate-500 dark:text-slate-400 space-y-1 list-disc pl-4">
            {!resumo.cargaAlvoVerificada && (
              <li>
                Carga-alvo vazia nesta escola: turma × matéria esperada não
                foi conferida. Cadastre no Gerador para a auditoria comparar
                carga-alvo × grade.
              </li>
            )}
            {!resumo.salasVerificadas && (
              <li>
                Salas não foram conferidas: esta escola não tem cadastro de
                salas (a sala é texto livre na célula; {resumo.salasNaGrade}{' '}
                {resumo.salasNaGrade === 1 ? 'sala distinta' : 'salas distintas'}{' '}
                na grade). Conflito de sala continua no alerta da aba Grade.
              </li>
            )}
          </ul>
        )}

        {limpo && (
          <div className="px-4 py-6 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 text-center space-y-1">
            <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 mx-auto" />
            <p className="text-sm font-medium text-emerald-900 dark:text-emerald-200">
              Nenhuma divergência de cadastro encontrada nesta escola.
            </p>
            <p className="text-xs text-emerald-700/80 dark:text-emerald-300/80">
              Grade, professores, matérias
              {resumo.cargaAlvoVerificada ? ' e carga-alvo' : ''} estão
              consistentes entre si.
            </p>
          </div>
        )}
      </section>

      {grupos
        .filter((grupo) => grupo.itens.length > 0)
        .map((grupo) => {
          const Icone = ICONES[grupo.tipo];
          const aberto = !fechados.has(grupo.tipo);
          return (
            <section
              key={grupo.tipo}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
              aria-label={grupo.titulo}
            >
              <button
                type="button"
                onClick={() => alternar(grupo.tipo)}
                aria-expanded={aberto}
                className="w-full flex flex-wrap items-center gap-2 px-4 sm:px-5 py-3.5 text-left cursor-pointer"
              >
                <Icone className="w-[18px] h-[18px] text-amber-600 dark:text-amber-400 shrink-0" />
                <span className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                  {grupo.titulo}
                </span>
                <span className="px-2 py-0.5 rounded-full text-xs font-bold tabular-nums bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200">
                  {grupo.itens.length}
                </span>
                <span className="w-full sm:w-auto text-xs text-slate-500 dark:text-slate-400">
                  {grupo.descricao}
                </span>
                <ChevronDown
                  className={`w-4 h-4 ml-auto text-slate-400 transition-transform ${
                    aberto ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {aberto && (
                <ul className="px-4 sm:px-5 pb-4 sm:pb-5 space-y-2.5">
                  {grupo.itens.map((item) => (
                    <li
                      key={item.id}
                      className={`rounded-lg border p-3.5 space-y-2 ${
                        item.severidade === 'erro'
                          ? 'border-red-200 dark:border-red-900/70 bg-red-50/50 dark:bg-red-950/25'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            item.severidade === 'erro'
                              ? 'bg-red-500'
                              : 'bg-amber-500'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {item.titulo}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                        {item.detalhe}
                      </p>

                      {item.exemplos.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {item.totalExemplos > item.exemplos.length
                              ? `Exemplos (${item.exemplos.length} de ${item.totalExemplos}):`
                              : 'Na grade:'}
                          </span>
                          {item.exemplos.map((registro) => (
                            <button
                              key={`${registro.dia}|${registro.horario}|${registro.turma}|${registro.professor}`}
                              type="button"
                              onClick={() => abrirCelula(registro)}
                              title="Abrir esta célula na grade"
                              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] text-slate-700 dark:text-slate-200 hover:border-blue-400 dark:hover:border-blue-600 transition-colors cursor-pointer"
                            >
                              <span className="font-mono font-bold">
                                {registro.turma}
                              </span>{' '}
                              {getLabelDia(registro.dia, config)},{' '}
                              {registro.horario} ·{' '}
                              {capitalize(registro.professor)}
                              {registro.salaRef
                                ? ` (${capitalize(registro.salaRef)})`
                                : ''}
                            </button>
                          ))}
                        </div>
                      )}

                      {item.acoes.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-0.5">
                          {item.acoes.map((acao) => (
                            <button
                              key={acao.rotulo}
                              type="button"
                              onClick={() => onAcao(acao)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-md hover:bg-blue-50 dark:hover:bg-blue-950/60 transition-colors cursor-pointer"
                            >
                              {acao.rotulo}
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          ))}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}

      <p className="text-xs text-slate-500 dark:text-slate-400 flex items-start gap-1.5 px-1">
        <BookOpen className="w-3.5 h-3.5 shrink-0 mt-0.5" />
        A auditoria olha só a escola ativa e recalcula a cada alteração na
        grade ou nos cadastros. Corrigir continua sendo manual, nas abas de
        cada cadastro — nenhum item é ajustado em silêncio.
      </p>
    </div>
  );
};
