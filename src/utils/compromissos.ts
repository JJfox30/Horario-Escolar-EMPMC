import {
  CompromissoItem,
  EscolaConfig,
  FeriadoItem,
  RegistroAula,
  TipoCompromisso,
} from '../types/schedule';
import { normalizar } from './scheduleParser';

/**
 * Lógica pura dos compromissos e do calendário escolar visual.
 *
 * Compromisso (reunião, avaliação, conselho, entrega, evento) NÃO cancela
 * aula — diferente de feriado/recesso. Ele aparece no calendário mensal,
 * no detalhe do dia e no Modo Quadro; quando bate com aula da turma ou
 * do professor envolvidos, o app só avisa, sem bloquear salvar.
 */

export const TIPOS_COMPROMISSO: { tipo: TipoCompromisso; rotulo: string }[] = [
  { tipo: 'reuniao', rotulo: 'Reunião' },
  { tipo: 'avaliacao', rotulo: 'Avaliação' },
  { tipo: 'conselho', rotulo: 'Conselho de classe' },
  { tipo: 'entrega', rotulo: 'Entrega' },
  { tipo: 'evento', rotulo: 'Evento' },
  { tipo: 'outro', rotulo: 'Outro' },
];

export function rotuloTipoCompromisso(tipo: TipoCompromisso): string {
  return TIPOS_COMPROMISSO.find((t) => t.tipo === tipo)?.rotulo || 'Outro';
}

const pad = (n: number) => String(n).padStart(2, '0');

export function dataBRDeData(data: Date): string {
  return `${pad(data.getDate())}/${pad(data.getMonth() + 1)}/${data.getFullYear()}`;
}

/** dd/MM/yyyy estrito: rejeita 31/02, 00/13 etc. (parseDataBR transborda). */
export function parseDataBREstrita(dataBR: string): Date | null {
  const m = String(dataBR || '')
    .trim()
    .match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const dia = Number(m[1]);
  const mes = Number(m[2]);
  const ano = Number(m[3]);
  const data = new Date(ano, mes - 1, dia);
  if (
    data.getFullYear() !== ano ||
    data.getMonth() !== mes - 1 ||
    data.getDate() !== dia
  ) {
    return null;
  }
  return data;
}

/** "2027-02-11" (input date) -> "11/02/2027"; '' se inválida. */
export function dataBRDeISO(iso: string): string {
  const m = String(iso || '')
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const dataBR = `${m[3]}/${m[2]}/${m[1]}`;
  return parseDataBREstrita(dataBR) ? dataBR : '';
}

/** "11/02/2027" -> "2027-02-11" (input date); '' se inválida. */
export function isoDeDataBR(dataBR: string): string {
  const data = parseDataBREstrita(dataBR);
  if (!data) return '';
  return `${data.getFullYear()}-${pad(data.getMonth() + 1)}-${pad(data.getDate())}`;
}

function horaValida(hora: unknown): string {
  const clean = typeof hora === 'string' ? hora.trim() : '';
  const m = clean.match(/^(\d{2}):(\d{2})$/);
  if (!m) return '';
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h <= 23 && min <= 59 ? clean : '';
}

function minutosDe(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((n) => parseInt(n, 10));
  return (Number.isNaN(h) ? 0 : h) * 60 + (Number.isNaN(m) ? 0 : m);
}

export function novoCompromissoId(): string {
  const cryptoRef = globalThis.crypto;
  if (cryptoRef && typeof cryptoRef.randomUUID === 'function') {
    return `compromisso-${cryptoRef.randomUUID()}`;
  }
  return `compromisso-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function cleanText(value: unknown): string {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
}

/**
 * Limpa compromissos vindos do armazenamento/backup. Backup antigo (sem o
 * campo) entra vazio; item sem título ou com data inválida é descartado;
 * horário inválido vira dia inteiro; fim antes do início é descartado.
 */
export function sanitizeCompromissos(value: unknown): CompromissoItem[] {
  if (!Array.isArray(value)) return [];
  const tipos = TIPOS_COMPROMISSO.map((t) => t.tipo);
  const seen = new Set<string>();
  return value
    .map((item, index) => {
      const raw = asRecord(item);
      const titulo = cleanText(raw.titulo);
      const dataBR = cleanText(raw.dataBR);
      if (!titulo || !parseDataBREstrita(dataBR)) return null;
      let id = cleanText(raw.id) || `compromisso-${index + 1}`;
      if (seen.has(id)) id = `${id}-${index + 1}`;
      seen.add(id);
      const tipo = tipos.includes(raw.tipo as TipoCompromisso)
        ? (raw.tipo as TipoCompromisso)
        : 'outro';
      const inicio = horaValida(raw.inicio);
      let fim = horaValida(raw.fim);
      if (fim && (!inicio || minutosDe(fim) <= minutosDe(inicio))) fim = '';
      const compromisso: CompromissoItem = { id, titulo, tipo, dataBR };
      if (inicio) compromisso.inicio = inicio;
      if (fim) compromisso.fim = fim;
      const turma = cleanText(raw.turma);
      if (turma) compromisso.turma = turma;
      const professor = cleanText(raw.professor);
      if (professor) compromisso.professor = professor;
      const observacao =
        typeof raw.observacao === 'string' ? raw.observacao.trim() : '';
      if (observacao) compromisso.observacao = observacao;
      return compromisso;
    })
    .filter((item): item is CompromissoItem => Boolean(item));
}

export type CompromissoInput = Omit<CompromissoItem, 'id'> & { id?: string };

/** Valida o formulário; devolve a mensagem de erro ou null se estiver ok. */
export function validarCompromisso(input: CompromissoInput): string | null {
  if (!input.titulo.trim()) return 'Informe o título do compromisso.';
  if (!parseDataBREstrita(input.dataBR)) return 'Informe uma data válida.';
  const inicio = horaValida(input.inicio || '');
  const fim = horaValida(input.fim || '');
  if (input.inicio && !inicio) return 'Horário de início inválido.';
  if (input.fim && !fim) return 'Horário de fim inválido.';
  if (fim && !inicio) return 'Informe o horário de início ou deixe os dois em branco (dia inteiro).';
  if (inicio && fim && minutosDe(fim) <= minutosDe(inicio)) {
    return 'O horário de fim precisa ser depois do início.';
  }
  return null;
}

function normalizarInput(input: CompromissoInput, id: string): CompromissoItem {
  return sanitizeCompromissos([{ ...input, id }])[0];
}

export function adicionarCompromisso(
  compromissos: CompromissoItem[],
  input: CompromissoInput
): CompromissoItem[] {
  const novo = normalizarInput(input, input.id || novoCompromissoId());
  return ordenarCompromissos([...compromissos, novo]);
}

export function atualizarCompromisso(
  compromissos: CompromissoItem[],
  id: string,
  input: CompromissoInput
): CompromissoItem[] {
  return ordenarCompromissos(
    compromissos.map((c) => (c.id === id ? normalizarInput(input, id) : c))
  );
}

export function removerCompromisso(
  compromissos: CompromissoItem[],
  id: string
): CompromissoItem[] {
  return compromissos.filter((c) => c.id !== id);
}

/** Dia inteiro primeiro, depois por horário de início; desempate por título. */
export function ordenarCompromissos(
  compromissos: CompromissoItem[]
): CompromissoItem[] {
  return [...compromissos].sort((a, b) => {
    const da = parseDataBREstrita(a.dataBR)?.getTime() || 0;
    const db = parseDataBREstrita(b.dataBR)?.getTime() || 0;
    if (da !== db) return da - db;
    const ia = a.inicio ? minutosDe(a.inicio) : -1;
    const ib = b.inicio ? minutosDe(b.inicio) : -1;
    if (ia !== ib) return ia - ib;
    return a.titulo.localeCompare(b.titulo, 'pt-BR', { sensitivity: 'base' });
  });
}

export function compromissosDoDia(
  compromissos: CompromissoItem[],
  dataBR: string
): CompromissoItem[] {
  return ordenarCompromissos(
    compromissos.filter((c) => c.dataBR === dataBR)
  );
}

/** "14:00–15:30", "14:00" ou "Dia inteiro". */
export function horarioCompromisso(c: CompromissoItem): string {
  if (!c.inicio) return 'Dia inteiro';
  return c.fim ? `${c.inicio}–${c.fim}` : c.inicio;
}

export interface CompromissosQuadro {
  hoje: CompromissoItem[];
  /** Primeiro compromisso depois de hoje, se houver. */
  proximo: CompromissoItem | null;
}

export function compromissosQuadro(
  compromissos: CompromissoItem[],
  agora: Date = new Date()
): CompromissosQuadro {
  const hojeBR = dataBRDeData(agora);
  const inicioHoje = new Date(
    agora.getFullYear(),
    agora.getMonth(),
    agora.getDate()
  ).getTime();
  const ordenados = ordenarCompromissos(compromissos);
  const hoje = ordenados.filter((c) => c.dataBR === hojeBR);
  const proximo =
    ordenados.find((c) => {
      const data = parseDataBREstrita(c.dataBR);
      return data !== null && data.getTime() > inicioHoje;
    }) || null;
  return { hoje, proximo };
}

// ---- Calendário mensal ----

export interface CelulaCalendario {
  data: Date;
  dataBR: string;
  dia: number;
  /** false nos dias do mês anterior/seguinte que completam as semanas. */
  mesAtual: boolean;
  hoje: boolean;
  feriados: FeriadoItem[];
  compromissos: CompromissoItem[];
}

export interface MesCalendario {
  ano: number;
  /** 0 = janeiro ... 11 = dezembro. */
  mes: number;
  /** Ex.: "fevereiro de 2027". */
  titulo: string;
  /** Semanas de domingo a sábado, só as necessárias para o mês. */
  semanas: CelulaCalendario[][];
}

/**
 * Monta a grade do mês (semanas dom–sáb) com as datas do calendário
 * (feriado/recesso/marco/condicional) e os compromissos de cada dia.
 */
export function montarMesCalendario(
  ano: number,
  mes: number,
  feriados: FeriadoItem[],
  compromissos: CompromissoItem[],
  hoje: Date = new Date()
): MesCalendario {
  const primeiro = new Date(ano, mes, 1);
  const inicioGrade = new Date(ano, mes, 1 - primeiro.getDay());
  const diasNoMes = new Date(ano, mes + 1, 0).getDate();
  const totalCelulas = Math.ceil((primeiro.getDay() + diasNoMes) / 7) * 7;
  const hojeBR = dataBRDeData(hoje);

  const feriadosPorData = new Map<string, FeriadoItem[]>();
  feriados.forEach((f) => {
    const lista = feriadosPorData.get(f.dataBR) || [];
    lista.push(f);
    feriadosPorData.set(f.dataBR, lista);
  });
  const compromissosPorData = new Map<string, CompromissoItem[]>();
  ordenarCompromissos(compromissos).forEach((c) => {
    const lista = compromissosPorData.get(c.dataBR) || [];
    lista.push(c);
    compromissosPorData.set(c.dataBR, lista);
  });

  const celulas: CelulaCalendario[] = [];
  for (let i = 0; i < totalCelulas; i += 1) {
    const data = new Date(
      inicioGrade.getFullYear(),
      inicioGrade.getMonth(),
      inicioGrade.getDate() + i
    );
    const dataBR = dataBRDeData(data);
    celulas.push({
      data,
      dataBR,
      dia: data.getDate(),
      mesAtual: data.getMonth() === mes,
      hoje: dataBR === hojeBR,
      feriados: feriadosPorData.get(dataBR) || [],
      compromissos: compromissosPorData.get(dataBR) || [],
    });
  }
  const semanas: CelulaCalendario[][] = [];
  for (let i = 0; i < celulas.length; i += 7) {
    semanas.push(celulas.slice(i, i + 7));
  }
  return {
    ano,
    mes,
    titulo: primeiro.toLocaleDateString('pt-BR', {
      month: 'long',
      year: 'numeric',
    }),
    semanas,
  };
}

/** Mês vizinho, com virada de ano (dez/2027 +1 = jan/2028). */
export function mesVizinho(
  ano: number,
  mes: number,
  delta: number
): { ano: number; mes: number } {
  const data = new Date(ano, mes + delta, 1);
  return { ano: data.getFullYear(), mes: data.getMonth() };
}

// ---- Etiquetas do dia no calendário mensal ----

export type TipoDataCalendario = NonNullable<FeriadoItem['tipo']>;

/** Rótulo do tipo de data do calendário (item antigo sem tipo = feriado). */
export function rotuloTipoData(tipo: FeriadoItem['tipo']): string {
  if (tipo === 'marco') return 'Marco';
  if (tipo === 'condicional') return 'Condicional';
  if (tipo === 'recesso') return 'Recesso';
  return 'Feriado';
}

/**
 * Horário curto para a etiqueta no celular, onde a célula é estreita:
 * "14:00" -> "14h", "14:30" -> "14h30", "07:05" -> "7h05".
 */
export function horarioCompacto(inicio: string): string {
  const m = String(inicio || '')
    .trim()
    .match(/^(\d{2}):(\d{2})$/);
  if (!m) return inicio || '';
  const hora = String(Number(m[1]));
  return m[2] === '00' ? `${hora}h` : `${hora}h${m[2]}`;
}

/** Uma faixinha colorida dentro da célula do dia. */
export interface EtiquetaDia {
  id: string;
  origem: 'data' | 'compromisso';
  /** Tipo da data (feriado/recesso/marco/condicional), se origem 'data'. */
  tipoData?: TipoDataCalendario;
  /** Tipo do compromisso, se origem 'compromisso'. */
  tipoCompromisso?: TipoCompromisso;
  /** "14:00" quando o compromisso tem horário; ausente = dia inteiro. */
  horario?: string;
  /** Texto visível da etiqueta (a tela trunca com reticências). */
  titulo: string;
  /** Texto completo, para title/tooltip da etiqueta. */
  tituloCompleto: string;
}

export interface EtiquetasDoDia {
  /** Etiquetas que cabem na célula, já ordenadas. */
  visiveis: EtiquetaDia[];
  /** Quantas ficaram de fora (viram "+N mais"). */
  restantes: number;
  total: number;
}

function etiquetaDeData(f: FeriadoItem): EtiquetaDia {
  return {
    id: f.id,
    origem: 'data',
    tipoData: f.tipo || 'feriado',
    titulo: f.descricao,
    tituloCompleto: `${rotuloTipoData(f.tipo)}: ${f.descricao}`,
  };
}

function etiquetaDeCompromisso(c: CompromissoItem): EtiquetaDia {
  const detalhes = [
    horarioCompromisso(c),
    c.turma ? `Turma ${c.turma}` : '',
    c.professor || '',
  ]
    .filter(Boolean)
    .join(' · ');
  return {
    id: c.id,
    origem: 'compromisso',
    tipoCompromisso: c.tipo,
    ...(c.inicio ? { horario: c.inicio } : {}),
    titulo: c.titulo,
    tituloCompleto: `${rotuloTipoCompromisso(c.tipo)}: ${c.titulo} (${detalhes})`,
  };
}

/**
 * Etiquetas da célula do dia, com corte para caber sem estourar a célula.
 *
 * Ordenação: a primeira data do calendário (feriado/recesso/marco/
 * condicional) abre a célula, discreta, porque explica o dia (ex.: sem
 * aula); em seguida vêm os compromissos — dia inteiro primeiro, depois
 * por horário —, que são o destaque visual; datas adicionais só entram
 * depois dos compromissos, para nunca empurrar um compromisso para fora
 * do corte. O que passar do limite vira "+N mais" e continua acessível
 * na janela do dia.
 */
export function etiquetasDoDia(
  feriados: FeriadoItem[],
  compromissos: CompromissoItem[],
  limite = 3
): EtiquetasDoDia {
  const ordenadas: EtiquetaDia[] = [
    ...(feriados.length ? [etiquetaDeData(feriados[0])] : []),
    ...ordenarCompromissos(compromissos).map(etiquetaDeCompromisso),
    ...feriados.slice(1).map(etiquetaDeData),
  ];
  const corte = Math.max(0, Math.floor(limite));
  return {
    visiveis: ordenadas.slice(0, corte),
    restantes: Math.max(0, ordenadas.length - corte),
    total: ordenadas.length,
  };
}

/**
 * Resumo do dia para leitores de tela (aria-label da célula): lista tudo,
 * sem o corte visual das etiquetas.
 */
export function resumoAcessivelDia(
  dataBR: string,
  feriados: FeriadoItem[],
  compromissos: CompromissoItem[]
): string {
  const itens = [
    ...feriados.map(
      (f) => `${rotuloTipoData(f.tipo).toLowerCase()}: ${f.descricao}`
    ),
    ...ordenarCompromissos(compromissos).map((c) => {
      const tipo = rotuloTipoCompromisso(c.tipo).toLowerCase();
      return c.inicio
        ? `${c.inicio} ${c.titulo} (${tipo})`
        : `${c.titulo} (${tipo}, dia inteiro)`;
    }),
  ];
  if (!itens.length) {
    return `${dataBR}, sem feriado ou compromisso. Abrir janela do dia`;
  }
  return `${dataBR}: ${itens.join('; ')}. Abrir janela do dia`;
}

// ---- Aviso de choque com aula ----

/**
 * Identidade do professor sem a sigla da matéria: "CIE KÊNIA" e "KÊNIA"
 * são a mesma pessoa, como no restante do sistema.
 */
function nomeProfessor(rotulo: string): string {
  const partes = normalizar(rotulo).split(/\s+/).filter(Boolean);
  return partes.length > 1 ? partes.slice(1).join(' ') : partes.join(' ');
}

function mesmoProfessor(a: string, b: string): boolean {
  return (
    normalizar(a) === normalizar(b) || nomeProfessor(a) === nomeProfessor(b)
  );
}

/**
 * Avisos (não bloqueantes) quando o compromisso bate com aula da turma
 * ou do professor envolvidos naquele dia da semana. Compromisso de dia
 * inteiro bate com qualquer aula do dia; só com início, bate com a aula
 * que contém aquele instante; com início e fim, com aulas sobrepostas.
 */
export function avisosChoqueCompromisso(
  compromisso: CompromissoInput,
  config: EscolaConfig,
  registros: RegistroAula[]
): string[] {
  if (!compromisso.turma && !compromisso.professor) return [];
  const data = parseDataBREstrita(compromisso.dataBR);
  if (!data) return [];
  const dia = config.dias.find((d) => d.diaNum === data.getDay());
  if (!dia) return [];

  const inicio = compromisso.inicio ? minutosDe(compromisso.inicio) : null;
  const fim = compromisso.fim ? minutosDe(compromisso.fim) : null;
  const bateHorario = (rotulo: string): boolean => {
    if (inicio === null) return true; // dia inteiro
    const slot = config.horarios.find(
      (h) => normalizar(h.rotulo) === normalizar(rotulo)
    );
    if (!slot) return false;
    const slotInicio = minutosDe(slot.inicio);
    const slotFim = minutosDe(slot.fim);
    if (fim === null) return inicio >= slotInicio && inicio < slotFim;
    return inicio < slotFim && fim > slotInicio;
  };

  const doDia = registros.filter(
    (r) => normalizar(r.dia) === normalizar(dia.nome) && bateHorario(r.horario)
  );
  const avisos: string[] = [];
  const descrever = (regs: RegistroAula[]) =>
    regs
      .map((r) => `${r.horario} aula (${r.turma} · ${r.professor})`)
      .join(', ');

  if (compromisso.turma) {
    const regs = doDia.filter(
      (r) => normalizar(r.turma) === normalizar(compromisso.turma as string)
    );
    if (regs.length) {
      avisos.push(
        `A turma ${compromisso.turma} tem aula neste horário: ${descrever(regs)}.`
      );
    }
  }
  if (compromisso.professor) {
    const regs = doDia.filter((r) =>
      mesmoProfessor(r.professor, compromisso.professor as string)
    );
    if (regs.length) {
      avisos.push(
        `${compromisso.professor} tem aula neste horário: ${descrever(regs)}.`
      );
    }
  }
  return avisos;
}

/** Renomear professor também atualiza os compromissos dele. */
export function renomearProfessorCompromissos(
  compromissos: CompromissoItem[],
  nomeAntigo: string,
  nomeNovo: string
): CompromissoItem[] {
  return compromissos.map((c) =>
    c.professor && mesmoProfessor(c.professor, nomeAntigo)
      ? { ...c, professor: nomeNovo }
      : c
  );
}
