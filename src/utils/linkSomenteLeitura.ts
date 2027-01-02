import { EscolaConfig, RegistroAula } from '../types/schedule';
import { montarGradeProfessor } from './gradeProfessor';
import { normalizar } from './scheduleParser';

/*
 * Link somente leitura sem backend (item 10/10).
 *
 * O link carrega um retrato mínimo da grade de UMA turma ou de UM
 * professor, codificado no hash da URL (#leitura=...). Hash não é
 * enviado ao servidor: quem abre o link vê só o que está no próprio
 * link — sem edição, sem cadastros e sem as outras escolas. Em troca,
 * quem tem o link vê os dados (não há senha nem revogação) e o retrato
 * não se atualiza sozinho: mudou a grade, gera-se um link novo.
 *
 * Formato: v1.<z|p>.<base64url>.<crc32>
 *   z = JSON comprimido (deflate-raw, CompressionStream do navegador)
 *   p = JSON puro (fallback sem CompressionStream ou se comprimir
 *       não compensar)
 * O CRC32 detecta link truncado/corrompido na cópia. A decodificação
 * valida tudo e nunca lança: entrada malformada vira { ok: false }.
 */

export type TipoLinkLeitura = 'turma' | 'professor';

export interface CelulaLeitura {
  dia: number; // índice em dias
  horario: number; // índice em horarios
  /** Turma: rótulo do professor/bloco. Professor: turma da aula. */
  principal: string;
  /** Professor: matéria/bloco. Turma: tipo quando não é regular. */
  detalhe: string;
  sala: string;
}

export interface SnapshotLeitura {
  versao: 1;
  tipo: TipoLinkLeitura;
  /** Turma (ex.: "6A") ou professor (ex.: "CIE KÊNIA"). */
  alvo: string;
  escola: string;
  anoLetivo: number;
  /** ISO do momento em que o link foi gerado (retrato). */
  geradoEm: string;
  dias: { nome: string; label: string }[];
  horarios: { rotulo: string; inicio: string; fim: string }[];
  celulas: CelulaLeitura[];
}

export type ResultadoDecodeLeitura =
  | { ok: true; snapshot: SnapshotLeitura }
  | { ok: false; erro: string };

/** Acima disso o link fica frágil (apps de mensagem truncam): bloqueia. */
export const LIMITE_URL_LEITURA = 8000;
/** Acima disso já avisa que o link está longo, mas ainda permite. */
export const AVISO_URL_LEITURA = 2000;

const MAX_HASH_CHARS = 16000;
const MAX_DIAS = 7;
const MAX_HORARIOS = 20;
const MAX_CELULAS = 500;
const MAX_TEXTO = 160;

const TIPO_REGISTRO_LABEL: Record<string, string> = {
  especial: 'Especial',
  acepate: 'ACEPATE',
  substituicao: 'Substituição',
};

function baseSnapshot(
  config: EscolaConfig,
  tipo: TipoLinkLeitura,
  alvo: string,
  geradoEm: Date
): Omit<SnapshotLeitura, 'celulas'> {
  return {
    versao: 1,
    tipo,
    alvo: alvo.trim(),
    escola: config.nomeEscola.trim(),
    anoLetivo: config.anoLetivo,
    geradoEm: geradoEm.toISOString(),
    dias: config.dias.map((d) => ({ nome: d.nome, label: d.label })),
    horarios: config.horarios.map((h) => ({
      rotulo: h.rotulo,
      inicio: h.inicio,
      fim: h.fim,
    })),
  };
}

function indiceDia(config: EscolaConfig, dia: string): number {
  return config.dias.findIndex((d) => normalizar(d.nome) === normalizar(dia));
}

function indiceHorario(config: EscolaConfig, horario: string): number {
  return config.horarios.findIndex(
    (h) => normalizar(h.rotulo) === normalizar(horario)
  );
}

/**
 * Retrato da grade de uma turma: só os registros dela (professor/bloco
 * e sala por horário). Nenhum dado de outra turma entra no link.
 */
export function montarSnapshotTurma(entrada: {
  config: EscolaConfig;
  registros: RegistroAula[];
  turma: string;
  geradoEm?: Date;
}): SnapshotLeitura {
  const { config, registros, turma } = entrada;
  const celulas: CelulaLeitura[] = [];
  registros
    .filter((r) => normalizar(r.turma) === normalizar(turma))
    .forEach((r) => {
      const dia = indiceDia(config, r.dia);
      const horario = indiceHorario(config, r.horario);
      if (dia < 0 || horario < 0) return;
      celulas.push({
        dia,
        horario,
        principal: r.professor.trim(),
        detalhe: TIPO_REGISTRO_LABEL[r.tipo] || '',
        sala: String(r.salaRef || '').trim(),
      });
    });
  celulas.sort((a, b) => a.dia - b.dia || a.horario - b.horario);
  return {
    ...baseSnapshot(config, 'turma', turma, entrada.geradoEm || new Date()),
    celulas,
  };
}

/**
 * Retrato da grade de um professor, com a mesma semântica da grade por
 * professor (blocos fixos citados entram; coletivos, não). Dados
 * mínimos: turma, matéria/bloco e sala — o rótulo completo do bloco
 * (que cita colegas) não entra no link.
 */
export function montarSnapshotProfessor(entrada: {
  config: EscolaConfig;
  registros: RegistroAula[];
  professor: string;
  geradoEm?: Date;
}): SnapshotLeitura {
  const { config, registros, professor } = entrada;
  const grade = montarGradeProfessor({ registros, professor, config });
  const celulas: CelulaLeitura[] = [];
  grade.linhas.forEach((linha) => {
    linha.celulas.forEach((celula) => {
      celula.aulas.forEach((aula) => {
        const dia = indiceDia(config, celula.dia);
        const horario = indiceHorario(config, celula.horario);
        if (dia < 0 || horario < 0) return;
        celulas.push({
          dia,
          horario,
          principal: aula.turma,
          detalhe: aula.blocoFixo
            ? `${aula.materia || 'Bloco'} · bloco fixo`
            : aula.materia,
          sala: aula.sala,
        });
      });
    });
  });
  celulas.sort((a, b) => a.dia - b.dia || a.horario - b.horario);
  return {
    ...baseSnapshot(
      config,
      'professor',
      professor,
      entrada.geradoEm || new Date()
    ),
    celulas,
  };
}

// ---------------------------------------------------------------------
// Codificação compacta: tuplas em vez de objetos com chaves repetidas.
// [versao, tipo(0=turma,1=professor), alvo, escola, ano, geradoEm,
//  dias[[nome,label]], horarios[[rotulo,inicio,fim]],
//  celulas[[dia,horario,principal,detalhe,sala]]]
// ---------------------------------------------------------------------

type PayloadCompacto = [
  number,
  number,
  string,
  string,
  number,
  string,
  [string, string][],
  [string, string, string][],
  [number, number, string, string, string][],
];

function compactar(s: SnapshotLeitura): PayloadCompacto {
  return [
    s.versao,
    s.tipo === 'professor' ? 1 : 0,
    s.alvo,
    s.escola,
    s.anoLetivo,
    s.geradoEm,
    s.dias.map((d) => [d.nome, d.label]),
    s.horarios.map((h) => [h.rotulo, h.inicio, h.fim]),
    s.celulas.map((c) => [c.dia, c.horario, c.principal, c.detalhe, c.sala]),
  ];
}

const textoValido = (v: unknown, max = MAX_TEXTO): v is string =>
  typeof v === 'string' && v.length <= max;

function expandir(raw: unknown): SnapshotLeitura | null {
  if (!Array.isArray(raw) || raw.length !== 9) return null;
  const [versao, tipoNum, alvo, escola, ano, geradoEm, dias, horarios, celulas] =
    raw as unknown[];
  if (versao !== 1) return null;
  if (tipoNum !== 0 && tipoNum !== 1) return null;
  if (!textoValido(alvo) || !alvo.trim()) return null;
  if (!textoValido(escola)) return null;
  if (
    typeof ano !== 'number' ||
    !Number.isInteger(ano) ||
    ano < 2000 ||
    ano > 2100
  )
    return null;
  if (!textoValido(geradoEm, 40) || Number.isNaN(Date.parse(geradoEm)))
    return null;
  if (!Array.isArray(dias) || dias.length === 0 || dias.length > MAX_DIAS)
    return null;
  if (
    !Array.isArray(horarios) ||
    horarios.length === 0 ||
    horarios.length > MAX_HORARIOS
  )
    return null;
  if (!Array.isArray(celulas) || celulas.length > MAX_CELULAS) return null;

  const diasOk: SnapshotLeitura['dias'] = [];
  for (const d of dias) {
    if (!Array.isArray(d) || d.length !== 2) return null;
    if (!textoValido(d[0], 60) || !textoValido(d[1], 60)) return null;
    diasOk.push({ nome: d[0], label: d[1] });
  }
  const horariosOk: SnapshotLeitura['horarios'] = [];
  for (const h of horarios) {
    if (!Array.isArray(h) || h.length !== 3) return null;
    if (!textoValido(h[0], 20) || !textoValido(h[1], 10) || !textoValido(h[2], 10))
      return null;
    horariosOk.push({ rotulo: h[0], inicio: h[1], fim: h[2] });
  }
  const celulasOk: CelulaLeitura[] = [];
  for (const c of celulas) {
    if (!Array.isArray(c) || c.length !== 5) return null;
    const [dia, horario, principal, detalhe, sala] = c as unknown[];
    if (
      typeof dia !== 'number' ||
      !Number.isInteger(dia) ||
      dia < 0 ||
      dia >= diasOk.length
    )
      return null;
    if (
      typeof horario !== 'number' ||
      !Number.isInteger(horario) ||
      horario < 0 ||
      horario >= horariosOk.length
    )
      return null;
    if (!textoValido(principal) || !textoValido(detalhe) || !textoValido(sala))
      return null;
    celulasOk.push({ dia, horario, principal, detalhe, sala });
  }

  return {
    versao: 1,
    tipo: tipoNum === 1 ? 'professor' : 'turma',
    alvo,
    escola,
    anoLetivo: ano,
    geradoEm,
    dias: diasOk,
    horarios: horariosOk,
    celulas: celulasOk,
  };
}

// CRC32 (IEEE) para detectar truncamento/corrupção na cópia do link.
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32Hex(bytes: Uint8Array): string {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0');
}

function bytesParaBase64Url(bytes: Uint8Array): string {
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlParaBytes(texto: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(texto)) return null;
  try {
    const b64 = texto.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

async function transformar(
  bytes: Uint8Array,
  stream: CompressionStream | DecompressionStream
): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  void writer.write(bytes as BufferSource).then(() => writer.close());
  const reader = stream.readable.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      partes.push(value);
      total += value.length;
    }
  }
  const saida = new Uint8Array(total);
  let offset = 0;
  partes.forEach((p) => {
    saida.set(p, offset);
    offset += p.length;
  });
  return saida;
}

/** Codifica o retrato no valor do hash (sem o "#leitura="). */
export async function codificarSnapshotLeitura(
  snapshot: SnapshotLeitura
): Promise<string> {
  const json = JSON.stringify(compactar(snapshot));
  const puro = new TextEncoder().encode(json);
  let modo: 'z' | 'p' = 'p';
  let bytes: Uint8Array = puro;
  try {
    if (typeof CompressionStream !== 'undefined') {
      const comprimido = await transformar(
        puro,
        new CompressionStream('deflate-raw')
      );
      if (comprimido.length < puro.length) {
        modo = 'z';
        bytes = comprimido;
      }
    }
  } catch {
    modo = 'p';
    bytes = puro;
  }
  return `v1.${modo}.${bytesParaBase64Url(bytes)}.${crc32Hex(bytes)}`;
}

const ERRO_LINK =
  'Este link de leitura está incompleto ou foi alterado. Peça um link novo a quem compartilhou a grade.';

/** Decodifica o valor do hash. Nunca lança: malformado vira erro. */
export async function decodificarSnapshotLeitura(
  valor: string
): Promise<ResultadoDecodeLeitura> {
  try {
    const texto = String(valor || '').trim();
    if (!texto || texto.length > MAX_HASH_CHARS) return { ok: false, erro: ERRO_LINK };
    const partes = texto.split('.');
    if (partes.length !== 4 || partes[0] !== 'v1') return { ok: false, erro: ERRO_LINK };
    const [, modo, dados, crc] = partes;
    if (modo !== 'z' && modo !== 'p') return { ok: false, erro: ERRO_LINK };
    if (!/^[0-9a-f]{8}$/.test(crc)) return { ok: false, erro: ERRO_LINK };
    const bytes = base64UrlParaBytes(dados);
    if (!bytes || crc32Hex(bytes) !== crc) return { ok: false, erro: ERRO_LINK };

    let jsonBytes: Uint8Array = bytes;
    if (modo === 'z') {
      if (typeof DecompressionStream === 'undefined')
        return { ok: false, erro: ERRO_LINK };
      jsonBytes = await transformar(
        bytes,
        new DecompressionStream('deflate-raw')
      );
      if (jsonBytes.length > 200_000) return { ok: false, erro: ERRO_LINK };
    }
    const parsed: unknown = JSON.parse(new TextDecoder().decode(jsonBytes));
    const snapshot = expandir(parsed);
    if (!snapshot) return { ok: false, erro: ERRO_LINK };
    return { ok: true, snapshot };
  } catch {
    return { ok: false, erro: ERRO_LINK };
  }
}

/**
 * Extrai o valor de leitura do hash da URL. Retorna null quando não há
 * link de leitura (abertura normal do sistema) e a string (possivelmente
 * malformada) quando há.
 */
export function extrairValorLeitura(hash: string): string | null {
  try {
    const limpo = String(hash || '').replace(/^#/, '');
    if (!limpo) return null;
    const params = new URLSearchParams(limpo);
    const valor = params.get('leitura');
    return valor === null ? null : valor;
  } catch {
    return null;
  }
}

/** Monta a URL completa do link a partir da URL atual (sem query/hash). */
export function construirUrlLeitura(urlAtual: string, valor: string): string {
  try {
    const url = new URL(urlAtual);
    return `${url.origin}${url.pathname}#leitura=${valor}`;
  } catch {
    return `#leitura=${valor}`;
  }
}

export interface AvaliacaoTamanhoUrl {
  caracteres: number;
  /** true quando passa do limite e não deve ser compartilhado assim. */
  excede: boolean;
  /** true quando está longo (avisar), mas dentro do limite. */
  longo: boolean;
  limite: number;
}

export function avaliarTamanhoUrl(url: string): AvaliacaoTamanhoUrl {
  const caracteres = url.length;
  return {
    caracteres,
    excede: caracteres > LIMITE_URL_LEITURA,
    longo: caracteres > AVISO_URL_LEITURA && caracteres <= LIMITE_URL_LEITURA,
    limite: LIMITE_URL_LEITURA,
  };
}
