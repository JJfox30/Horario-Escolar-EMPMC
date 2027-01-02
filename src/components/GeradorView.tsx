import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Lock, Sparkles, Wand2 } from 'lucide-react';
import {
  CargaAlvoEntry,
  EscolaConfig,
  IndisponibilidadeProfessor,
  MateriaEntry,
  RegistroAula,
} from '../types/schedule';
import {
  construirModeloGerador,
  detectarChoquesSala,
  gerarHorario,
  ModeloGerador,
  ResultadoGerador,
  validarGeracao,
} from '../utils/geradorHorario';
import {
  gerarAPartirCargaAlvo,
  resumoCargaAlvo,
  validarCargaAlvo,
} from '../utils/cargaAlvo';
import {
  mapaIndisponibilidadesSolver,
  preferenciasEvitarUltimoHorario,
  resumoIndisponibilidades,
} from '../utils/indisponibilidade';
import {
  chaveCelulaComparacao,
  compararPreviaComAtual,
} from '../utils/compararPrevia';
import { ComparacaoPreviaPanel } from './ComparacaoPreviaPanel';
import { ConfirmModal } from './ConfirmModal';
import { IndisponibilidadePanel } from './IndisponibilidadePanel';
import { CargaAlvoPanel } from './CargaAlvoPanel';

interface GeradorViewProps {
  config: EscolaConfig;
  registros: RegistroAula[];
  materias: MateriaEntry[];
  /** Professores da escola ativa (grade + cadastro). */
  professores: string[];
  indisponibilidades: IndisponibilidadeProfessor[];
  onChangeIndisponibilidades: (
    lista: IndisponibilidadeProfessor[]
  ) => void;
  cargaAlvo: CargaAlvoEntry[];
  onChangeCargaAlvo: (lista: CargaAlvoEntry[]) => void;
  canEdit: boolean;
  onRequestUnlock: () => void;
  onApply: (registros: RegistroAula[]) => void;
}

type FonteGerador = 'grade-atual' | 'carga-alvo';

export const GeradorView: React.FC<GeradorViewProps> = ({
  config,
  registros,
  materias,
  professores,
  indisponibilidades,
  onChangeIndisponibilidades,
  cargaAlvo,
  onChangeCargaAlvo,
  canEdit,
  onRequestUnlock,
  onApply,
}) => {
  const [seed, setSeed] = useState(2027);
  const [gerando, setGerando] = useState(false);
  const [resultado, setResultado] = useState<ResultadoGerador | null>(null);
  const [errosValidacao, setErrosValidacao] = useState<string[]>([]);
  const [confirmandoAplicar, setConfirmandoAplicar] = useState(false);
  const [aplicado, setAplicado] = useState(false);
  const [destacarAlteradas, setDestacarAlteradas] = useState(true);
  const [fonte, setFonte] = useState<FonteGerador>('grade-atual');
  const [modeloPrevia, setModeloPrevia] = useState<ModeloGerador | null>(null);

  const modelo = useMemo(
    () => construirModeloGerador(config, registros),
    [config, registros]
  );
  const choquesAtuais = useMemo(
    () => detectarChoquesSala(registros),
    [registros]
  );
  const totalCargaAtual = modelo.itens.reduce((s, it) => s + it.quantidade, 0);
  const resumoCarga = resumoCargaAlvo(cargaAlvo);
  const totalCarga =
    fonte === 'carga-alvo' ? resumoCarga.totalAulas : totalCargaAtual;
  const problemasCargaAlvo = useMemo(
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
  const errosCargaAlvo = problemasCargaAlvo.filter(
    (p) => p.severidade === 'erro'
  );
  const choquesPrevia = useMemo(
    () => (resultado ? detectarChoquesSala(resultado.registros) : []),
    [resultado]
  );
  const resumoIndisp = resumoIndisponibilidades(indisponibilidades);
  // Comparação somente leitura da prévia com a grade atual (antes de aplicar).
  const comparacao = useMemo(
    () =>
      resultado
        ? compararPreviaComAtual({
            config,
            registrosAtuais: registros,
            registrosPrevia: resultado.registros,
            indisponibilidades,
          })
        : null,
    [config, registros, resultado, indisponibilidades]
  );
  const celulasAlteradas = useMemo(
    () =>
      new Map(
        (comparacao?.celulasAlteradas || []).map((celula) => [
          celula.chave,
          celula,
        ])
      ),
    [comparacao]
  );
  const podeAplicar =
    !!resultado &&
    resultado.custoDuro === 0 &&
    resultado.naoAlocadas.length === 0 &&
    resultado.conflitosFixos.length === 0 &&
    errosValidacao.length === 0;

  // Marcação nova invalida a prévia: ela foi gerada com outras restrições.
  const invalidarPrevia = () => {
    setResultado(null);
    setModeloPrevia(null);
    setErrosValidacao([]);
    setAplicado(false);
  };
  const handleChangeIndisponibilidades = (
    lista: IndisponibilidadeProfessor[]
  ) => {
    onChangeIndisponibilidades(lista);
    invalidarPrevia();
  };
  const handleChangeCargaAlvo = (lista: CargaAlvoEntry[]) => {
    onChangeCargaAlvo(lista);
    invalidarPrevia();
  };
  const handleChangeFonte = (novaFonte: FonteGerador) => {
    setFonte(novaFonte);
    invalidarPrevia();
  };

  const gerar = () => {
    setGerando(true);
    setAplicado(false);
    // Deixa a tela atualizar antes do cálculo (síncrono, ~1s).
    setTimeout(() => {
      const opcoes = {
        seed,
        indisponibilidades: mapaIndisponibilidadesSolver(
          config,
          indisponibilidades
        ),
        evitarUltimoHorario: preferenciasEvitarUltimoHorario(
          indisponibilidades
        ),
      };
      const { modelo: modeloUsado, resultado: gerado } =
        fonte === 'carga-alvo'
          ? gerarAPartirCargaAlvo(config, registros, cargaAlvo, materias, opcoes)
          : { modelo, resultado: gerarHorario(modelo, opcoes) };
      setModeloPrevia(modeloUsado);
      setResultado(gerado);
      setErrosValidacao(validarGeracao(modeloUsado, gerado, opcoes));
      setGerando(false);
    }, 30);
  };

  const aplicar = () => {
    if (!resultado) return;
    onApply(resultado.registros);
    setConfirmandoAplicar(false);
    setAplicado(true);
    setResultado(null);
    setModeloPrevia(null);
    setErrosValidacao([]);
  };

  return (
    <div className="space-y-4">
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5 space-y-3">
        <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <Wand2 className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          Gerador automático de grade
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          Gera uma grade nova a partir dos dados já cadastrados desta escola.
          Na fonte <strong>Grade atual</strong> (padrão), a carga de cada
          professor/turma é contada da grade de hoje; na fonte{' '}
          <strong>Carga-alvo</strong>, ela vem do cadastro de aulas/semana
          por matéria × turma logo abaixo. Os blocos fixos (vivência,
          conexão, pré-médio, clubes etc.) ficam onde estão e o resultado é
          uma <strong>prévia</strong> — a grade atual só muda se você
          aplicar e confirmar.
        </p>
        <div
          className="flex flex-wrap gap-2"
          role="radiogroup"
          aria-label="Fonte da carga do gerador"
        >
          {(
            [
              ['grade-atual', 'Grade atual'],
              ['carga-alvo', 'Carga-alvo'],
            ] as [FonteGerador, string][]
          ).map(([valor, rotulo]) => (
            <button
              key={valor}
              type="button"
              role="radio"
              aria-checked={fonte === valor}
              onClick={() => handleChangeFonte(valor)}
              className={`px-3 py-1.5 text-sm font-medium rounded-md border cursor-pointer ${
                fonte === valor
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700'
              }`}
            >
              {rotulo}
            </button>
          ))}
          <span className="text-xs text-slate-500 dark:text-slate-400 self-center">
            {fonte === 'carga-alvo'
              ? 'A prévia usa o cadastro de carga-alvo desta escola.'
              : 'A prévia usa a carga contada da grade atual.'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
            {totalCarga} aulas regulares (
            {fonte === 'carga-alvo' ? 'carga-alvo' : 'grade atual'})
          </span>
          <span className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
            {modelo.totalFixos} blocos fixos preservados
          </span>
          <span className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
            {modelo.turmas.length} turmas · {modelo.dias.length} dias ·{' '}
            {modelo.horarios.length} horários
          </span>
          <span className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
            {resumoIndisp.horariosMarcados} horário(s) indisponível(is) de{' '}
            {resumoIndisp.professores} professor(es)
          </span>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm text-slate-700 dark:text-slate-200">
            <span className="block mb-1 font-medium">Semente</span>
            <input
              type="number"
              step={1}
              value={seed}
              onChange={(e) => setSeed(parseInt(e.target.value, 10) || 0)}
              className="w-28 px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              aria-label="Semente do gerador"
            />
          </label>
          <button
            type="button"
            onClick={gerar}
            disabled={gerando || totalCarga === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            {gerando ? 'Gerando…' : 'Gerar prévia'}
          </button>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Mesma semente, mesmo resultado. Troque a semente para outra
            proposta.
          </span>
        </div>
        {totalCarga === 0 && (
          <p className="text-sm text-amber-700 dark:text-amber-300">
            {fonte === 'carga-alvo'
              ? 'A carga-alvo desta escola ainda está vazia. Importe a carga atual no painel abaixo ou adicione linhas de matéria × turma.'
              : 'Esta escola ainda não tem aulas regulares na grade, então não há carga para o gerador distribuir. Lance ou importe uma grade primeiro — ou cadastre a carga-alvo abaixo.'}
          </p>
        )}
        {fonte === 'carga-alvo' && errosCargaAlvo.length > 0 && (
          <p className="text-sm text-red-700 dark:text-red-300 flex items-start gap-1.5">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
            A carga-alvo tem {errosCargaAlvo.length} inconsistência(s) —
            veja o painel abaixo antes de gerar. A prévia pode ser gerada
            para conferir, mas não pode ser aplicada enquanto elas existirem.
          </p>
        )}
        {aplicado && (
          <p className="text-sm text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" />
            Grade gerada aplicada. Confira na aba Grade Horária.
          </p>
        )}
      </section>

      <CargaAlvoPanel
        config={config}
        registros={registros}
        materias={materias}
        professores={professores}
        indisponibilidades={indisponibilidades}
        cargaAlvo={cargaAlvo}
        canEdit={canEdit}
        onRequestUnlock={onRequestUnlock}
        onChange={handleChangeCargaAlvo}
      />

      <IndisponibilidadePanel
        config={config}
        registros={registros}
        professores={professores}
        indisponibilidades={indisponibilidades}
        canEdit={canEdit}
        onRequestUnlock={onRequestUnlock}
        onChange={handleChangeIndisponibilidades}
      />

      <section
        className={`border rounded-lg p-4 sm:p-5 space-y-2 ${
          choquesAtuais.length
            ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800'
            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
        }`}
      >
        <h3 className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          {choquesAtuais.length ? (
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
          ) : (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
          )}
          Choques de sala na grade atual: {choquesAtuais.length}
        </h3>
        {choquesAtuais.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Nenhuma sala está em duas turmas ao mesmo tempo.
          </p>
        ) : (
          <>
            <p className="text-sm text-slate-700 dark:text-slate-300">
              Sinalizados abaixo, sem correção silenciosa. A prévia gerada
              não repete esses choques.
            </p>
            <ul className="space-y-1.5 text-sm text-slate-800 dark:text-slate-200">
              {choquesAtuais.map((choque, i) => (
                <li
                  key={i}
                  className="bg-white/70 dark:bg-slate-900/60 border border-amber-200 dark:border-amber-900 rounded-md px-3 py-2"
                >
                  <strong>
                    {choque.dia}, {choque.horario} aula — {choque.sala}
                  </strong>{' '}
                  em {choque.turmas.join(' e ')}: {choque.aulas.join(' × ')}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      {resultado && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 sm:p-5 space-y-3">
          <h3 className="font-semibold text-slate-900 dark:text-slate-100">
            Prévia gerada (semente {resultado.seed})
          </h3>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
              {resultado.alocadas}/{resultado.totalAulas} aulas alocadas
            </span>
            <span
              className={`px-2.5 py-1 rounded-md ${
                resultado.custoDuro === 0
                  ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-200'
                  : 'bg-red-100 dark:bg-red-950 text-red-800 dark:text-red-200'
              }`}
            >
              {resultado.custoDuro === 0
                ? 'Zero conflito duro'
                : `${resultado.custoDuro} conflito(s) duro(s) restante(s)`}
            </span>
            <span
              className={`px-2.5 py-1 rounded-md ${
                choquesPrevia.length === 0
                  ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-200'
                  : 'bg-red-100 dark:bg-red-950 text-red-800 dark:text-red-200'
              }`}
            >
              {choquesPrevia.length} choque(s) de sala na prévia
            </span>
            <span className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
              {resultado.janelas} janelas de professores
            </span>
            {resumoIndisp.preferencias > 0 && (
              <span className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                {resultado.ultimosHorariosEvitaveis} aula(s) no último
                horário de quem pediu para evitar
              </span>
            )}
            {resultado.conflitosFixos.length > 0 && (
              <span className="px-2.5 py-1 rounded-md bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-200">
                {resultado.conflitosFixos.length} bloco(s) fixo(s) em
                horário indisponível
              </span>
            )}
          </div>

          {comparacao && (
            <ComparacaoPreviaPanel
              comparacao={comparacao}
              destacarAlteradas={destacarAlteradas}
              onChangeDestacarAlteradas={setDestacarAlteradas}
            />
          )}

          {resultado.naoAlocadas.length > 0 && (
            <div className="text-sm text-red-700 dark:text-red-300 space-y-1">
              <p className="font-semibold">Aulas que não couberam:</p>
              <ul className="list-disc pl-5">
                {resultado.naoAlocadas.map((n, i) => (
                  <li key={i}>
                    {n.rotulo || modeloPrevia?.itens[n.item]?.rotulo || modelo.itens[n.item]?.rotulo} ({n.turma}) — {n.motivo}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {resultado.motivosInviabilidade.length > 0 && (
            <div className="text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-md px-3 py-2 space-y-1">
              <p className="font-semibold">
                O que impede zerar os conflitos:
              </p>
              <ul className="list-disc pl-5">
                {resultado.motivosInviabilidade.map((motivo, i) => (
                  <li key={i}>{motivo}</li>
                ))}
              </ul>
            </div>
          )}
          {resultado.conflitosRestantes.length > 0 && (
            <div className="text-sm text-red-700 dark:text-red-300 space-y-1">
              <p className="font-semibold">Conflitos restantes:</p>
              <ul className="list-disc pl-5">
                {resultado.conflitosRestantes.map((c, i) => (
                  <li key={i}>
                    {c.rotulo} no {c.turma}, {c.dia}, {c.horario} aula —{' '}
                    {c.motivo}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {errosValidacao.length > 0 && (
            <div className="text-sm text-red-700 dark:text-red-300 space-y-1">
              <p className="font-semibold">Validação da prévia:</p>
              <ul className="list-disc pl-5">
                {errosValidacao.map((erro, i) => (
                  <li key={i}>{erro}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="min-w-full text-xs sm:text-sm border-collapse">
              <thead>
                <tr>
                  <th className="border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5 text-left">
                    Dia / Aula
                  </th>
                  {(modeloPrevia || modelo).turmas.map((turma) => (
                    <th
                      key={turma}
                      className="border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5 text-left"
                    >
                      {turma}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(modeloPrevia || modelo).dias.map((dia, di) =>
                  (modeloPrevia || modelo).horarios.map((horario, hi) => {
                    const slot = di * (modeloPrevia || modelo).nHor + hi;
                    return (
                      <tr key={`${dia}-${horario}`}>
                        <th className="border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5 text-left whitespace-nowrap">
                          {config.dias[di]?.label || dia} · {horario}
                        </th>
                        {(modeloPrevia || modelo).turmas.map((turma) => {
                          const cel = resultado.grade[`${turma}|${slot}`];
                          const alterada = celulasAlteradas.get(
                            chaveCelulaComparacao(turma, dia, horario)
                          );
                          const destacar =
                            destacarAlteradas && !!alterada;
                          return (
                            <td
                              key={turma}
                              title={
                                alterada
                                  ? `Antes: ${alterada.antes || '(vazia)'} → Prévia: ${alterada.depois || '(vazia)'}`
                                  : undefined
                              }
                              className={`border px-2 py-1.5 align-top ${
                                destacar
                                  ? 'border-amber-400 dark:border-amber-600 bg-amber-100 dark:bg-amber-950/60 text-slate-900 dark:text-amber-100'
                                  : cel?.tipo === 'fixo'
                                    ? 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                                    : 'border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                              }`}
                            >
                              {cel?.texto || '—'}
                              {destacar && (
                                <span className="block text-[0.65rem] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                                  alterada
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {canEdit ? (
              <button
                type="button"
                onClick={() => setConfirmandoAplicar(true)}
                disabled={!podeAplicar}
                className="px-4 py-2 text-sm font-semibold text-white bg-emerald-600 rounded-md hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                Aplicar esta grade
              </button>
            ) : (
              <button
                type="button"
                onClick={onRequestUnlock}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                Desbloquear edição para aplicar
              </button>
            )}
            {!podeAplicar && (
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Aplicar fica liberado quando a prévia estiver sem conflitos,
                sem aulas de fora, sem bloco fixo em horário indisponível e
                aprovada na validação.
              </span>
            )}
          </div>
        </section>
      )}

      <ConfirmModal
        open={confirmandoAplicar}
        title="Aplicar a grade gerada?"
        description="A grade atual desta escola será substituída pela prévia gerada. Confira o impacto antes de continuar."
        details={
          resultado
            ? [
                `${resultado.alocadas} aulas regulares redistribuídas, sem conflito de professor ou sala.`,
                `${modelo.totalFixos} blocos fixos mantidos exatamente como estão.`,
                'Professores, matérias, turmas, dias, horários, calendário, indisponibilidades e carga-alvo não são alterados.',
                ...(resumoIndisp.horariosMarcados > 0
                  ? [
                      `Indisponibilidades respeitadas: ${resumoIndisp.horariosMarcados} horário(s) de ${resumoIndisp.professores} professor(es).`,
                    ]
                  : []),
                ...(comparacao
                  ? [
                      `Impacto: ${comparacao.mudam} aula(s) mudam de lugar e ${comparacao.permanecem} permanecem; choques de sala ${comparacao.conflitosSalaAntes} → ${comparacao.conflitosSalaDepois}, janelas ${comparacao.janelasAntes} → ${comparacao.janelasDepois}.`,
                    ]
                  : []),
                `Registros: ${registros.length} atuais → ${resultado.registros.length} na grade gerada.`,
                'A versão atual da grade é guardada no histórico (aba Escola) antes de aplicar, para desfazer depois.',
              ]
            : []
        }
        confirmLabel="Aplicar grade gerada"
        variant="danger"
        onConfirm={aplicar}
        onCancel={() => setConfirmandoAplicar(false)}
      />
    </div>
  );
};
