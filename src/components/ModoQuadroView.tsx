import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarCheck,
  CalendarOff,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Droplets,
  Maximize,
  Minimize,
  Moon,
  Sun,
} from 'lucide-react';
import {
  buscarClima,
  CLIMA_LOCAL_PADRAO,
  ClimaQuadro,
  IconeClima,
} from '../utils/climaOpenMeteo';
import {
  CompromissoItem,
  EscolaConfig,
  FeriadoItem,
  RegistroAula,
} from '../types/schedule';
import {
  compromissosQuadro,
  horarioCompromisso,
  rotuloTipoCompromisso,
} from '../utils/compromissos';
import {
  gradeDoDiaQuadro,
  LinhaGradeQuadro,
  montarQuadroDoDia,
  parseSimulacaoQuadro,
  SlotQuadro,
} from '../utils/modoQuadro';

interface ModoQuadroViewProps {
  config: EscolaConfig;
  registros: RegistroAula[];
  feriados: FeriadoItem[];
  compromissos: CompromissoItem[];
  nomeEscola: string;
  isDark: boolean;
  onToggleTema: () => void;
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Modo Quadro (TV): somente leitura, fonte grande e alto contraste.
 * Mostra a grade do dia atual da escola ativa (horários × turmas),
 * relógio, data e destaque do horário atual e do próximo. Atualiza a
 * cada segundo (relógio) e recalcula o quadro a cada minuto e na virada
 * de horário/dia. Em fim de semana, feriado ou recesso, mostra o aviso
 * e a grade do próximo dia letivo.
 *
 * Para testar fora do horário de aula: ?tab=quadro&simular=2027-02-11T07:20
 * (o relógio continua andando a partir do instante simulado).
 */
export function ModoQuadroView({
  config,
  registros,
  feriados,
  compromissos,
  nomeEscola,
  isDark,
  onToggleTema,
}: ModoQuadroViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const linhaAtualRef = useRef<HTMLTableRowElement>(null);
  const [telaCheia, setTelaCheia] = useState(false);
  // Fallback quando a Fullscreen API não existe ou é recusada (ex.: iOS):
  // o quadro ocupa a janela inteira, sem edição, e Esc sai.
  const [telaCheiaFallback, setTelaCheiaFallback] = useState(false);

  const simulacao = useMemo(() => {
    try {
      const base = parseSimulacaoQuadro(window.location.search);
      return base ? { base, inicioReal: Date.now() } : null;
    } catch {
      return null;
    }
  }, []);

  const [agora, setAgora] = useState<Date>(() =>
    simulacao ? simulacao.base : new Date()
  );

  useEffect(() => {
    const tick = () =>
      setAgora(
        simulacao
          ? new Date(simulacao.base.getTime() + (Date.now() - simulacao.inicioReal))
          : new Date()
      );
    tick();
    const timer = window.setInterval(tick, 1000);
    const onVisivel = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisivel);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisivel);
    };
  }, [simulacao]);

  const quadro = useMemo(
    () => montarQuadroDoDia(config, feriados, agora),
    [config, feriados, agora]
  );

  // Compromissos de hoje e o próximo, discretos sob o clima. Não cancelam
  // aula: é só aviso para quem olha o quadro.
  const compromissosDoQuadro = useMemo(
    () => compromissosQuadro(compromissos, agora),
    [compromissos, agora]
  );

  // Clima (Open-Meteo): busca ao abrir e a cada 30 min. Em erro, mantém o
  // último valor com aviso discreto; sem nenhum valor, esconde o clima.
  // Nunca quebra o quadro.
  const climaLocal = config.climaLocal || CLIMA_LOCAL_PADRAO;
  const [clima, setClima] = useState<ClimaQuadro | null>(null);
  const [climaDesatualizado, setClimaDesatualizado] = useState(false);
  useEffect(() => {
    let cancelado = false;
    const atualizar = async () => {
      try {
        const novo = await buscarClima(climaLocal);
        if (!cancelado) {
          setClima(novo);
          setClimaDesatualizado(false);
        }
      } catch {
        if (!cancelado) setClimaDesatualizado(true);
      }
    };
    void atualizar();
    const timer = window.setInterval(atualizar, 30 * 60 * 1000);
    return () => {
      cancelado = true;
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [climaLocal.cidade, climaLocal.latitude, climaLocal.longitude]);

  // Dia exibido na grade: hoje, se letivo; senão o próximo dia letivo.
  const diaGrade = quadro.letivo
    ? { nome: quadro.diaNome || '', label: quadro.diaLabel }
    : quadro.proximoDiaLetivo
      ? {
          nome: quadro.proximoDiaLetivo.diaNome,
          label: quadro.proximoDiaLetivo.diaLabel,
        }
      : null;

  const grade = useMemo(
    () =>
      diaGrade
        ? gradeDoDiaQuadro(
            config,
            registros,
            diaGrade.nome,
            quadro.letivo ? quadro.slots : undefined
          )
        : null,
    [config, registros, diaGrade?.nome, quadro.letivo, quadro.slots]
  );

  useEffect(() => {
    const onChange = () =>
      setTelaCheia(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const alternarTelaCheia = useCallback(async () => {
    if (telaCheiaFallback) {
      setTelaCheiaFallback(false);
      return;
    }
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
      } else {
        setTelaCheiaFallback(true);
      }
    } catch {
      setTelaCheiaFallback(true);
    }
  }, [telaCheiaFallback]);

  // Esc sai do fallback; em tela cheia de verdade o navegador já trata.
  useEffect(() => {
    if (!telaCheiaFallback) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTelaCheiaFallback(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [telaCheiaFallback]);

  // Mantém a linha da aula atual visível quando o horário vira.
  const rotuloAtual = quadro.horarioAtual?.rotulo || null;
  useEffect(() => {
    if (rotuloAtual) {
      linhaAtualRef.current?.scrollIntoView({
        block: 'center',
        behavior: 'smooth',
      });
    }
  }, [rotuloAtual]);

  const emTelaCheia = telaCheia || telaCheiaFallback;
  const relogio = `${pad(agora.getHours())}:${pad(agora.getMinutes())}:${pad(agora.getSeconds())}`;

  return (
    <div
      ref={containerRef}
      className={`bg-white text-slate-950 dark:bg-slate-950 dark:text-white ${
        telaCheiaFallback
          ? 'fixed inset-0 z-50 overflow-auto'
          : telaCheia
            ? 'h-full overflow-auto'
            : 'rounded-lg border border-slate-300 dark:border-slate-700'
      }`}
    >
      <div className="mx-auto max-w-[1920px] px-3 py-3 sm:px-6 sm:py-5">
        {/* Cabeçalho: escola, data, relógio e controles */}
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <p className="font-bold leading-tight text-[clamp(1.4rem,3vw,2.6rem)]">
              {nomeEscola}
            </p>
            <p className="capitalize text-slate-700 dark:text-slate-200 text-[clamp(1rem,2vw,1.7rem)]">
              {quadro.dataExtenso}
            </p>
            {clima && (
              <p
                className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold text-slate-800 dark:text-slate-100 text-[clamp(1rem,2vw,1.7rem)]"
                aria-label={`Clima em ${clima.cidade}: ${Math.round(clima.temperaturaAtual)} graus, ${clima.condicao.texto}`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <IconeDoClima icone={clima.condicao.icone} />
                  {Math.round(clima.temperaturaAtual)}°C
                </span>
                <span>{clima.condicao.texto}</span>
                {clima.minima !== null && clima.maxima !== null && (
                  <span className="tabular-nums">
                    {Math.round(clima.minima)}°–{Math.round(clima.maxima)}°
                  </span>
                )}
                {clima.chanceChuva !== null && (
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Droplets className="h-[0.9em] w-[0.9em]" aria-hidden />
                    {Math.round(clima.chanceChuva)}%
                  </span>
                )}
                <span className="font-medium opacity-75">{clima.cidade}</span>
                {climaDesatualizado && (
                  <span className="text-[0.65em] font-medium opacity-75">
                    (clima pode estar desatualizado)
                  </span>
                )}
              </p>
            )}
            {(compromissosDoQuadro.hoje.length > 0 ||
              compromissosDoQuadro.proximo) && (
              <div className="mt-2 space-y-0.5 font-semibold text-slate-800 dark:text-slate-100 text-[clamp(0.95rem,1.8vw,1.5rem)]">
                {compromissosDoQuadro.hoje.map((c) => (
                  <p key={c.id} className="flex items-baseline gap-2">
                    <CalendarCheck
                      className="h-[0.9em] w-[0.9em] shrink-0 translate-y-[0.1em]"
                      aria-hidden
                    />
                    <span>
                      Hoje: {c.titulo}
                      <span className="font-medium opacity-75">
                        {' '}
                        · {rotuloTipoCompromisso(c.tipo)} ·{' '}
                        {horarioCompromisso(c)}
                        {c.turma ? ` · Turma ${c.turma}` : ''}
                        {c.professor ? ` · ${c.professor}` : ''}
                      </span>
                    </span>
                  </p>
                ))}
                {compromissosDoQuadro.proximo && (
                  <p className="flex items-baseline gap-2 opacity-80">
                    <CalendarCheck
                      className="h-[0.9em] w-[0.9em] shrink-0 translate-y-[0.1em]"
                      aria-hidden
                    />
                    <span>
                      Próximo compromisso: {compromissosDoQuadro.proximo.titulo}
                      <span className="font-medium opacity-75">
                        {' '}
                        · {compromissosDoQuadro.proximo.dataBR} ·{' '}
                        {horarioCompromisso(compromissosDoQuadro.proximo)}
                      </span>
                    </span>
                  </p>
                )}
              </div>
            )}
            {simulacao && (
              <span className="mt-1 inline-block rounded bg-amber-200 px-2 py-0.5 text-sm font-bold text-amber-950">
                Simulação de horário (parâmetro simular na URL)
              </span>
            )}
          </div>

          <div className="text-right">
            <p
              className="font-bold tabular-nums leading-none text-[clamp(2.6rem,7vw,6rem)]"
              aria-label={`Hora atual: ${relogio}`}
            >
              {relogio}
            </p>
            <div className="mt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onToggleTema}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-400 px-3 py-2 text-sm font-semibold hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-800 cursor-pointer"
                title={isDark ? 'Tema claro' : 'Tema escuro'}
              >
                {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                {isDark ? 'Claro' : 'Escuro'}
              </button>
              <button
                type="button"
                onClick={alternarTelaCheia}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer"
              >
                {emTelaCheia ? (
                  <Minimize className="h-4 w-4" />
                ) : (
                  <Maximize className="h-4 w-4" />
                )}
                {emTelaCheia ? 'Sair da tela cheia' : 'Tela cheia'}
              </button>
            </div>
          </div>
        </div>

        {/* Status do momento */}
        <div
          className={`mt-3 rounded-lg px-4 py-3 font-bold text-[clamp(1.1rem,2.4vw,2rem)] ${
            quadro.letivo
              ? quadro.fase === 'em-aula'
                ? 'bg-amber-300 text-slate-950'
                : 'bg-blue-700 text-white'
              : 'bg-slate-800 text-white dark:bg-slate-800'
          }`}
          role="status"
        >
          {!quadro.letivo && (
            <CalendarOff className="mr-2 inline h-[1em] w-[1em] align-[-0.1em]" />
          )}
          {quadro.statusTexto}
          {quadro.avisoHoje && quadro.letivo && (
            <span className="block font-semibold text-[0.7em]">
              {quadro.avisoHoje}
            </span>
          )}
          {!quadro.letivo && quadro.proximoDiaLetivo && (
            <span className="block font-semibold text-[0.7em]">
              Próximo dia letivo: {quadro.proximoDiaLetivo.diaLabel},{' '}
              {quadro.proximoDiaLetivo.dataBR}
              {quadro.proximoDiaLetivo.aviso
                ? ` · ${quadro.proximoDiaLetivo.aviso}`
                : ''}
            </span>
          )}
        </div>

        {/* Grade do dia (ou do próximo dia letivo) */}
        {grade && diaGrade ? (
          <>
            {!quadro.letivo && (
              <p className="mt-4 font-bold text-[clamp(1.1rem,2.2vw,1.8rem)]">
                Grade de {diaGrade.label}
                {quadro.proximoDiaLetivo
                  ? ` (${quadro.proximoDiaLetivo.dataBR})`
                  : ''}
              </p>
            )}
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse">
                <thead>
                  <tr>
                    <th className="border border-slate-400 bg-slate-900 px-3 py-2 text-left font-bold text-white dark:border-slate-600 dark:bg-slate-800 text-[clamp(1rem,1.8vw,1.6rem)]">
                      Horário
                    </th>
                    {grade.turmas.map((turma) => (
                      <th
                        key={turma}
                        className="border border-slate-400 bg-slate-900 px-3 py-2 text-left font-bold text-white dark:border-slate-600 dark:bg-slate-800 text-[clamp(1.1rem,2vw,1.9rem)]"
                      >
                        {turma}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {grade.linhas.map((linha) => (
                    <LinhaQuadro
                      key={linha.slot.rotulo}
                      linha={linha}
                      refAtual={
                        quadro.letivo &&
                        (linha.slot as SlotQuadro).estado === 'atual'
                          ? linhaAtualRef
                          : undefined
                      }
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <p className="mt-6 font-semibold text-[clamp(1.1rem,2.2vw,1.8rem)]">
            Nenhum dia letivo encontrado no calendário desta escola.
          </p>
        )}

        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
          Modo quadro somente leitura — atualiza sozinho a cada minuto e na
          virada de horário. Esc sai da tela cheia.
        </p>
      </div>
    </div>
  );
}

function IconeDoClima({ icone }: { icone: IconeClima }) {
  const classe = 'h-[1.1em] w-[1.1em]';
  switch (icone) {
    case 'sol':
      return <Sun className={classe} aria-hidden />;
    case 'sol-nuvem':
      return <CloudSun className={classe} aria-hidden />;
    case 'neblina':
      return <CloudFog className={classe} aria-hidden />;
    case 'chuvisco':
      return <CloudDrizzle className={classe} aria-hidden />;
    case 'chuva':
      return <CloudRain className={classe} aria-hidden />;
    case 'neve':
      return <CloudSnow className={classe} aria-hidden />;
    case 'temporal':
      return <CloudLightning className={classe} aria-hidden />;
    default:
      return <Cloud className={classe} aria-hidden />;
  }
}

function LinhaQuadro({
  linha,
  refAtual,
}: {
  linha: LinhaGradeQuadro;
  refAtual?: React.RefObject<HTMLTableRowElement | null>;
}) {
  const slot = linha.slot as SlotQuadro;
  const estado = slot.estado;
  const classeLinha =
    estado === 'atual'
      ? 'bg-amber-300 text-slate-950'
      : estado === 'proximo'
        ? 'bg-blue-100 text-slate-950 dark:bg-blue-900 dark:text-white'
        : estado === 'passado'
          ? 'text-slate-500 dark:text-slate-400'
          : '';
  return (
    <tr ref={refAtual} className={classeLinha}>
      <th
        scope="row"
        className={`sticky left-0 border border-slate-400 px-3 py-2 text-left align-top dark:border-slate-600 ${
          estado === 'atual'
            ? 'bg-amber-300'
            : estado === 'proximo'
              ? 'bg-blue-100 dark:bg-blue-900'
              : 'bg-white dark:bg-slate-950'
        }`}
      >
        <span className="block font-bold tabular-nums text-[clamp(1.1rem,2vw,1.9rem)]">
          {slot.rotulo}
        </span>
        <span className="block font-semibold tabular-nums text-[clamp(0.85rem,1.4vw,1.25rem)]">
          {slot.inicio}–{slot.fim}
        </span>
        {estado === 'atual' && (
          <span className="mt-1 inline-block rounded bg-slate-950 px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-amber-300">
            Agora
          </span>
        )}
        {estado === 'proximo' && (
          <span className="mt-1 inline-block rounded bg-blue-700 px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-white">
            Próxima
          </span>
        )}
      </th>
      {linha.celulas.map((registrosCelula, idx) => (
        <td
          key={idx}
          className="border border-slate-400 px-3 py-2 align-top dark:border-slate-600"
        >
          {registrosCelula.length ? (
            registrosCelula.map((reg, i) => (
              <div key={i} className={i > 0 ? 'mt-1 border-t border-slate-400/60 pt-1' : ''}>
                <span
                  className={`block leading-tight text-[clamp(0.95rem,1.6vw,1.5rem)] ${
                    estado === 'atual' ? 'font-bold' : 'font-semibold'
                  }`}
                >
                  {reg.professor}
                </span>
                {reg.salaRef && (
                  <span className="block leading-tight opacity-80 text-[clamp(0.8rem,1.2vw,1.1rem)]">
                    {reg.salaRef}
                  </span>
                )}
              </div>
            ))
          ) : (
            <span className="opacity-50 text-[clamp(0.95rem,1.6vw,1.5rem)]">—</span>
          )}
        </td>
      ))}
    </tr>
  );
}
