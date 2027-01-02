import {
  EscolaConfig,
  FeriadoItem,
  HorarioConfig,
  RegistroAula,
} from '../types/schedule';
import { isDataSemAula } from './calendarioEscolar2027';
import { normalizar } from './scheduleParser';

/**
 * Lógica pura do Modo Quadro (TV): dado o instante atual, a configuração
 * da escola ativa e o calendário, decide se hoje é dia letivo, qual é o
 * horário atual e o próximo, e qual é o próximo dia letivo quando hoje
 * não tem aula (fim de semana, feriado ou recesso). Sem edição: o quadro
 * só lê a grade já cadastrada.
 */

export type EstadoSlotQuadro = 'atual' | 'proximo' | 'passado' | 'futuro';

export interface SlotQuadro extends HorarioConfig {
  estado: EstadoSlotQuadro;
  /** Minutos até começar (só no próximo horário de hoje). */
  minutosParaInicio: number | null;
  /** Minutos até terminar (só no horário atual). */
  minutosRestantes: number | null;
}

export interface DiaLetivoQuadro {
  data: Date;
  dataBR: string;
  diaNome: string;
  diaLabel: string;
  /** Marco/condicional do calendário nesse dia, se houver. */
  aviso: string | null;
}

export type MotivoSemAula = 'fim-de-semana' | 'feriado' | 'recesso';

export interface QuadroDoDia {
  /** true quando hoje é dia de aula na escola ativa. */
  letivo: boolean;
  motivoSemAula: MotivoSemAula | null;
  /** Descrição do feriado/recesso, quando houver. */
  descricaoSemAula: string | null;
  /** Marco/condicional de hoje (não cancela aula), quando houver. */
  avisoHoje: string | null;
  dataBR: string;
  /** Ex.: "quinta-feira, 11 de fevereiro de 2027". */
  dataExtenso: string;
  diaNome: string | null;
  diaLabel: string;
  slots: SlotQuadro[];
  horarioAtual: SlotQuadro | null;
  proximoHorario: SlotQuadro | null;
  /** Antes da primeira aula, intervalo/almoço ou aulas encerradas. */
  fase: 'antes' | 'em-aula' | 'intervalo' | 'encerrado' | 'sem-aula';
  statusTexto: string;
  /**
   * Próximo dia letivo: preenchido quando hoje não tem aula ou quando as
   * aulas de hoje já encerraram. Null se nenhum dia letivo for achado no
   * horizonte de busca (ex.: escola sem dias configurados).
   */
  proximoDiaLetivo: DiaLetivoQuadro | null;
}

const pad = (n: number) => String(n).padStart(2, '0');

export function dataBRDe(data: Date): string {
  return `${pad(data.getDate())}/${pad(data.getMonth() + 1)}/${data.getFullYear()}`;
}

export function dataExtensoDe(data: Date): string {
  return data.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function minutosDe(hhmm: string): number {
  const [h, m] = String(hhmm || '').split(':').map((n) => parseInt(n, 10));
  return (Number.isNaN(h) ? 0 : h) * 60 + (Number.isNaN(m) ? 0 : m);
}

function feriadoSemAulaEm(
  feriados: FeriadoItem[],
  data: Date
): FeriadoItem | null {
  const alvo = dataBRDe(data);
  return (
    feriados.find((f) => f.dataBR.trim() === alvo && isDataSemAula(f)) || null
  );
}

function avisoEm(feriados: FeriadoItem[], data: Date): string | null {
  const alvo = dataBRDe(data);
  const item = feriados.find(
    (f) => f.dataBR.trim() === alvo && !isDataSemAula(f)
  );
  return item?.descricao || null;
}

function diaConfigurado(config: EscolaConfig, data: Date) {
  return config.dias.find((d) => d.diaNum === data.getDay()) || null;
}

/**
 * Procura o próximo dia letivo a partir de amanhã, pulando dias sem aula
 * na configuração da escola (fim de semana) e feriados/recessos do
 * calendário. Marco e extensão condicional não cancelam aula.
 */
export function proximoDiaLetivo(
  config: EscolaConfig,
  feriados: FeriadoItem[],
  aPartirDe: Date,
  horizonteDias = 370
): DiaLetivoQuadro | null {
  if (!config.dias.length) return null;
  for (let i = 1; i <= horizonteDias; i += 1) {
    const data = new Date(
      aPartirDe.getFullYear(),
      aPartirDe.getMonth(),
      aPartirDe.getDate() + i
    );
    const dia = diaConfigurado(config, data);
    if (!dia) continue;
    if (feriadoSemAulaEm(feriados, data)) continue;
    return {
      data,
      dataBR: dataBRDe(data),
      diaNome: dia.nome,
      diaLabel: dia.label,
      aviso: avisoEm(feriados, data),
    };
  }
  return null;
}

function textoMinutos(minutos: number): string {
  if (minutos <= 1) return '1 min';
  if (minutos < 60) return `${minutos} min`;
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return m ? `${h}h${pad(m)}` : `${h}h`;
}

export function montarQuadroDoDia(
  config: EscolaConfig,
  feriados: FeriadoItem[],
  agora: Date = new Date()
): QuadroDoDia {
  const dataBR = dataBRDe(agora);
  const dataExtenso = dataExtensoDe(agora);
  const avisoHoje = avisoEm(feriados, agora);
  const semAula = feriadoSemAulaEm(feriados, agora);
  const diaHoje = diaConfigurado(config, agora);
  const proximo = proximoDiaLetivo(config, feriados, agora);

  if (semAula || !diaHoje) {
    const motivo: MotivoSemAula = semAula
      ? semAula.tipo === 'recesso'
        ? 'recesso'
        : 'feriado'
      : 'fim-de-semana';
    const descricao = semAula?.descricao || null;
    const base =
      motivo === 'fim-de-semana'
        ? 'Fim de semana — sem aulas hoje'
        : `${motivo === 'recesso' ? 'Recesso' : 'Feriado'} — sem aulas hoje`;
    return {
      letivo: false,
      motivoSemAula: motivo,
      descricaoSemAula: descricao,
      avisoHoje,
      dataBR,
      dataExtenso,
      diaNome: diaHoje?.nome || null,
      diaLabel:
        diaHoje?.label ||
        agora.toLocaleDateString('pt-BR', { weekday: 'long' }),
      slots: [],
      horarioAtual: null,
      proximoHorario: null,
      fase: 'sem-aula',
      statusTexto: descricao ? `${base}: ${descricao}` : base,
      proximoDiaLetivo: proximo,
    };
  }

  const agoraSeg =
    agora.getHours() * 3600 + agora.getMinutes() * 60 + agora.getSeconds();
  const ordenados = [...config.horarios].sort(
    (a, b) => minutosDe(a.inicio) - minutosDe(b.inicio)
  );

  let atualIdx = -1;
  let proximoIdx = -1;
  ordenados.forEach((slot, idx) => {
    const inicioSeg = minutosDe(slot.inicio) * 60;
    const fimSeg = minutosDe(slot.fim) * 60;
    if (agoraSeg >= inicioSeg && agoraSeg < fimSeg) atualIdx = idx;
    if (proximoIdx < 0 && inicioSeg > agoraSeg) proximoIdx = idx;
  });

  const slots: SlotQuadro[] = ordenados.map((slot, idx) => {
    const inicioSeg = minutosDe(slot.inicio) * 60;
    const fimSeg = minutosDe(slot.fim) * 60;
    let estado: EstadoSlotQuadro = 'futuro';
    if (idx === atualIdx) estado = 'atual';
    else if (idx === proximoIdx) estado = 'proximo';
    else if (fimSeg <= agoraSeg) estado = 'passado';
    return {
      ...slot,
      estado,
      minutosParaInicio:
        idx === proximoIdx
          ? Math.max(1, Math.ceil((inicioSeg - agoraSeg) / 60))
          : null,
      minutosRestantes:
        idx === atualIdx
          ? Math.max(1, Math.ceil((fimSeg - agoraSeg) / 60))
          : null,
    };
  });

  const horarioAtual = atualIdx >= 0 ? slots[atualIdx] : null;
  const proximoHorario = proximoIdx >= 0 ? slots[proximoIdx] : null;

  let fase: QuadroDoDia['fase'];
  let statusTexto: string;
  if (horarioAtual) {
    fase = 'em-aula';
    statusTexto = `Agora: ${horarioAtual.rotulo} aula (${horarioAtual.inicio}–${horarioAtual.fim}) · termina em ${textoMinutos(horarioAtual.minutosRestantes || 0)}`;
    if (proximoHorario) {
      statusTexto += ` · próxima: ${proximoHorario.rotulo} às ${proximoHorario.inicio}`;
    }
  } else if (proximoHorario) {
    const primeira = slots[0];
    fase =
      primeira && agoraSeg < minutosDe(primeira.inicio) * 60
        ? 'antes'
        : 'intervalo';
    const rotuloFase = fase === 'antes' ? 'Antes das aulas' : 'Intervalo';
    statusTexto = `${rotuloFase} · próxima aula: ${proximoHorario.rotulo} às ${proximoHorario.inicio} (em ${textoMinutos(proximoHorario.minutosParaInicio || 0)})`;
  } else {
    fase = 'encerrado';
    statusTexto = 'Aulas de hoje encerradas';
    if (proximo) {
      statusTexto += ` · próximo dia letivo: ${proximo.diaLabel}, ${proximo.dataBR}`;
    }
  }

  return {
    letivo: true,
    motivoSemAula: null,
    descricaoSemAula: null,
    avisoHoje,
    dataBR,
    dataExtenso,
    diaNome: diaHoje.nome,
    diaLabel: diaHoje.label,
    slots,
    horarioAtual,
    proximoHorario,
    fase,
    statusTexto,
    proximoDiaLetivo: fase === 'encerrado' ? proximo : null,
  };
}

export interface LinhaGradeQuadro {
  slot: SlotQuadro | HorarioConfig;
  /** Uma lista de registros por turma (pode ter mais de um ou nenhum). */
  celulas: RegistroAula[][];
}

/**
 * Grade de um dia para o quadro: linhas = horários da configuração,
 * colunas = turmas da configuração. Registros casam por dia/horário/turma
 * normalizados (sem acento/caixa), como no restante do sistema.
 */
export function gradeDoDiaQuadro(
  config: EscolaConfig,
  registros: RegistroAula[],
  diaNome: string,
  slots?: SlotQuadro[]
): { turmas: string[]; linhas: LinhaGradeQuadro[] } {
  const turmas = config.turmas.map((t) => t.nome);
  const horarios: (SlotQuadro | HorarioConfig)[] =
    slots && slots.length
      ? slots
      : [...config.horarios].sort(
          (a, b) => minutosDe(a.inicio) - minutosDe(b.inicio)
        );
  const doDia = registros.filter(
    (r) => normalizar(r.dia) === normalizar(diaNome)
  );
  const linhas = horarios.map((slot) => ({
    slot,
    celulas: turmas.map((turma) =>
      doDia.filter(
        (r) =>
          normalizar(r.horario) === normalizar(slot.rotulo) &&
          normalizar(r.turma) === normalizar(turma)
      )
    ),
  }));
  return { turmas, linhas };
}

/**
 * Instante simulado para testar o quadro fora do horário de aula:
 * `?tab=quadro&simular=2027-02-11T07:20`. Retorna null se ausente/inválido.
 * O relógio continua andando a partir do instante simulado.
 */
export function parseSimulacaoQuadro(search: string): Date | null {
  try {
    const valor = new URLSearchParams(search).get('simular');
    if (!valor) return null;
    const m = valor.match(
      /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/
    );
    if (!m) return null;
    const data = new Date(
      Number(m[1]),
      Number(m[2]) - 1,
      Number(m[3]),
      Number(m[4]),
      Number(m[5]),
      Number(m[6] || 0)
    );
    return Number.isNaN(data.getTime()) ? null : data;
  } catch {
    return null;
  }
}
