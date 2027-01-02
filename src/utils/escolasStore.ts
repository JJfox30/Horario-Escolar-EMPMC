import {
  CargaAlvoEntry,
  CompromissoItem,
  ControleRegistro,
  DispatchConfig,
  EmailEntry,
  EscolaConfig,
  EscolaSalva,
  EscolasState,
  FeriadoItem,
  IndisponibilidadeProfessor,
  MateriaEntry,
  RegistroAula,
  TipoRegistro,
} from '../types/schedule';
import {
  cloneEscolaConfig,
  DEFAULT_ESCOLA_CONFIG,
  sanitizeEscolaConfig,
} from './escolaConfig';
import { sanitizeMaterias } from './materiasCadastro';
import { sanitizeIndisponibilidades } from './indisponibilidade';
import { sanitizeCargaAlvo } from './cargaAlvo';
import { sanitizeCompromissos } from './compromissos';
import {
  DEFAULT_EMAILS,
  DEFAULT_FERIADOS,
  getDefaultRegistros,
} from '../data/defaultSchedule';

export const ESCOLAS_STORAGE_KEY = 'horario_escolar_escolas_v1';

export const DEFAULT_DISPATCH_CONFIG: DispatchConfig = {
  dataInicio: '2026-03-03',
  dataFim: '2026-07-10',
  pularJaEnviados: true,
  limiteAulasSemanais: 15,
};

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type EscolaPacote = Omit<
  EscolaSalva,
  'id' | 'atualizadoEm' | 'materias' | 'indisponibilidades' | 'cargaAlvo' | 'compromissos'
> &
  Partial<
    Pick<
      EscolaSalva,
      | 'id'
      | 'atualizadoEm'
      | 'materias'
      | 'indisponibilidades'
      | 'cargaAlvo'
      | 'compromissos'
    >
  >;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function cleanText(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.trim() : fallback;
}

export function newEscolaId(): string {
  const cryptoRef = globalThis.crypto;
  if (cryptoRef && typeof cryptoRef.randomUUID === 'function') {
    return `escola-${cryptoRef.randomUUID()}`;
  }
  return `escola-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function sanitizeRegistros(value: unknown): RegistroAula[] {
  if (!Array.isArray(value)) return [];
  const tipos: TipoRegistro[] = ['regular', 'especial', 'acepate', 'substituicao'];
  return value
    .map((item) => {
      const raw = asRecord(item);
      const dia = cleanText(raw.dia);
      const horario = cleanText(raw.horario);
      const turma = cleanText(raw.turma);
      const professor = cleanText(raw.professor);
      if (!dia || !horario || !turma || !professor) return null;
      const tipo = tipos.includes(raw.tipo as TipoRegistro)
        ? (raw.tipo as TipoRegistro)
        : 'regular';
      const registro: RegistroAula = {
        dia,
        horario,
        turma,
        professor,
        salaRef: cleanText(raw.salaRef),
        tipo,
      };
      const textoOriginal = cleanText(raw.textoOriginal);
      if (textoOriginal) registro.textoOriginal = textoOriginal;
      return registro;
    })
    .filter((item): item is RegistroAula => Boolean(item));
}

function sanitizeEmails(value: unknown): EmailEntry[] {
  if (!Array.isArray(value)) return [];
  // `emails` também é o cadastro de professores da escola: um professor
  // recém-adicionado numa escola nova pode ainda não ter e-mail. Exigir
  // e-mail aqui fazia esse cadastro sumir ao salvar/recarregar.
  const byKey = new Map<string, EmailEntry>();
  value.forEach((item) => {
    const raw = asRecord(item);
    const nome = cleanText(raw.nome).replace(/\s+/g, ' ');
    if (!nome) return;
    const email = cleanText(raw.email).toLowerCase();
    const key = nome
      .toUpperCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const existing = byKey.get(key);
    byKey.set(key, {
      nome,
      email: email || existing?.email || '',
    });
  });
  return Array.from(byKey.values());
}

function sanitizeFeriados(value: unknown): FeriadoItem[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item, index) => {
      const raw = asRecord(item);
      const tipo = cleanText(raw.tipo);
      return {
        id: cleanText(raw.id, `feriado-${index + 1}`),
        dataBR: cleanText(raw.dataBR),
        descricao: cleanText(raw.descricao),
        ...(tipo === 'feriado' ||
        tipo === 'recesso' ||
        tipo === 'marco' ||
        tipo === 'condicional'
          ? { tipo: tipo as NonNullable<FeriadoItem['tipo']> }
          : {}),
      };
    })
    .filter((item) => item.dataBR && item.descricao);
}

function sanitizeControle(
  value: unknown
): Record<string, ControleRegistro> {
  const raw = asRecord(value);
  const controle: Record<string, ControleRegistro> = {};
  Object.entries(raw).forEach(([key, item]) => {
    const entry = asRecord(item);
    const chaveNormalizada = cleanText(entry.chaveNormalizada, key);
    if (!chaveNormalizada) return;
    controle[chaveNormalizada] = {
      chaveNormalizada,
      nomeOriginal: cleanText(entry.nomeOriginal),
      email: cleanText(entry.email),
      dataEnvio: cleanText(entry.dataEnvio),
      status: 'OK',
    };
  });
  return controle;
}

export function sanitizeDispatchConfig(value: unknown): DispatchConfig {
  const raw = asRecord(value);
  const limite = Number(raw.limiteAulasSemanais);
  return {
    dataInicio: cleanText(raw.dataInicio, DEFAULT_DISPATCH_CONFIG.dataInicio),
    dataFim: cleanText(raw.dataFim, DEFAULT_DISPATCH_CONFIG.dataFim),
    pularJaEnviados:
      typeof raw.pularJaEnviados === 'boolean'
        ? raw.pularJaEnviados
        : DEFAULT_DISPATCH_CONFIG.pularJaEnviados,
    limiteAulasSemanais:
      Number.isFinite(limite) && limite > 0
        ? limite
        : DEFAULT_DISPATCH_CONFIG.limiteAulasSemanais,
  };
}

export function sanitizeEscolaSalva(
  value: unknown,
  options: { forceNewId?: boolean } = {}
): EscolaSalva {
  const raw = asRecord(value);
  // Aceita tanto o pacote novo ({ config, registros, ... }) quanto o
  // backup antigo de escola única ({ escolaConfig, registros, ... }).
  const config = sanitizeEscolaConfig(raw.config ?? raw.escolaConfig);
  const registros = sanitizeRegistros(raw.registros);
  const emails = sanitizeEmails(raw.emails);
  return {
    id: options.forceNewId ? newEscolaId() : cleanText(raw.id) || newEscolaId(),
    config,
    registros,
    emails,
    materias: sanitizeMaterias(raw.materias, registros, emails),
    // Backup antigo (sem o campo) entra sem indisponibilidade; marcações
    // de dia/horário que não existe na config da escola são descartadas.
    indisponibilidades: sanitizeIndisponibilidades(
      raw.indisponibilidades,
      config
    ),
    // Backup antigo (sem o campo) entra sem carga-alvo cadastrada.
    cargaAlvo: sanitizeCargaAlvo(raw.cargaAlvo, config),
    feriados: sanitizeFeriados(raw.feriados),
    // Backup antigo (sem o campo) entra sem compromissos.
    compromissos: sanitizeCompromissos(raw.compromissos),
    controle: sanitizeControle(raw.controle),
    dispatchConfig: sanitizeDispatchConfig(raw.dispatchConfig),
    atualizadoEm: cleanText(raw.atualizadoEm) || new Date().toISOString(),
  };
}

export function cloneEscolaSalva(escola: EscolaSalva): EscolaSalva {
  return cloneJson(escola);
}

export function createEscolaSalva(pacote: EscolaPacote): EscolaSalva {
  return sanitizeEscolaSalva({
    ...pacote,
    id: pacote.id || newEscolaId(),
    atualizadoEm: pacote.atualizadoEm || new Date().toISOString(),
  });
}

export function createDefaultEscolaSalva(): EscolaSalva {
  return createEscolaSalva({
    config: cloneEscolaConfig(DEFAULT_ESCOLA_CONFIG),
    registros: getDefaultRegistros(),
    emails: cloneJson(DEFAULT_EMAILS),
    feriados: cloneJson(DEFAULT_FERIADOS),
    controle: {},
    dispatchConfig: { ...DEFAULT_DISPATCH_CONFIG },
  });
}

export function sanitizeEscolasState(value: unknown): EscolasState | null {
  const raw = asRecord(value);
  if (!Array.isArray(raw.escolas) || raw.escolas.length === 0) return null;

  const seen = new Set<string>();
  const escolas = raw.escolas.map((item) => {
    const escola = sanitizeEscolaSalva(item);
    if (seen.has(escola.id)) escola.id = newEscolaId();
    seen.add(escola.id);
    return escola;
  });
  const ativaIdRaw = cleanText(raw.ativaId);
  const ativaId = escolas.some((e) => e.id === ativaIdRaw)
    ? ativaIdRaw
    : escolas[0].id;
  return { versao: 1, ativaId, escolas };
}

export function getEscolaAtiva(state: EscolasState): EscolaSalva {
  return (
    state.escolas.find((e) => e.id === state.ativaId) || state.escolas[0]
  );
}

/**
 * Lê a lista de escolas salvas. Se ainda não existir (usuário da versão de
 * escola única), monta a lista com a escola atual vinda das chaves antigas,
 * já ativa, sem perder grade, e-mails, feriados, controle ou envio.
 */
export function loadEscolasState(
  storage: StorageLike,
  loadLegacyPacote: () => EscolaPacote
): EscolasState {
  try {
    const raw = storage.getItem(ESCOLAS_STORAGE_KEY);
    if (raw) {
      const parsed = sanitizeEscolasState(JSON.parse(raw));
      if (parsed) return parsed;
    }
  } catch {
    // Cai para a migração a partir das chaves antigas.
  }
  const escola = createEscolaSalva(loadLegacyPacote());
  return { versao: 1, ativaId: escola.id, escolas: [escola] };
}

export function saveEscolasState(
  storage: StorageLike,
  state: EscolasState
): void {
  try {
    storage.setItem(ESCOLAS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Armazenamento cheio/indisponível: a escola ativa continua nas chaves
    // antigas, gravadas pelo App como espelho.
  }
}

/** Substitui o pacote da escola ativa pelo estado atual da tela. */
export function replaceEscolaAtiva(
  state: EscolasState,
  pacote: EscolaPacote
): EscolasState {
  const ativa = getEscolaAtiva(state);
  const atualizada = createEscolaSalva({
    ...pacote,
    id: ativa.id,
    atualizadoEm: new Date().toISOString(),
  });
  return {
    ...state,
    escolas: state.escolas.map((e) => (e.id === ativa.id ? atualizada : e)),
  };
}

export function addEscolas(
  state: EscolasState,
  novas: EscolaSalva[],
  activate: 'first' | 'last' | 'none' = 'last'
): EscolasState {
  if (!novas.length) return state;
  const escolas = [...state.escolas, ...novas.map(cloneEscolaSalva)];
  const ativaId =
    activate === 'first'
      ? novas[0].id
      : activate === 'last'
        ? novas[novas.length - 1].id
        : state.ativaId;
  return { ...state, ativaId, escolas };
}

export function renameEscola(
  state: EscolasState,
  id: string,
  nomeEscola: string,
  anoLetivo: number
): EscolasState {
  return {
    ...state,
    escolas: state.escolas.map((e) =>
      e.id === id
        ? {
            ...e,
            config: sanitizeEscolaConfig({
              ...e.config,
              nomeEscola: nomeEscola.trim() || e.config.nomeEscola,
              anoLetivo,
            }),
            atualizadoEm: new Date().toISOString(),
          }
        : e
    ),
  };
}

/**
 * Duplica uma escola com o pacote completo (configuração, grade, e-mails,
 * matérias, indisponibilidades, carga-alvo, feriados e config. de envio), já nomeada "Cópia de X" para renomear em
 * seguida — ex.: EMPMC 2026 → duplicar → renomear para EMPMC 2027 ou EMTC.
 * A cópia é independente: editar nela não mexe na original. O controle de
 * envios nasce zerado, porque ninguém recebeu o horário da cópia ainda.
 */
export function duplicateEscola(source: EscolaSalva): EscolaSalva {
  const copia = cloneEscolaSalva(source);
  return createEscolaSalva({
    config: {
      ...copia.config,
      nomeEscola: `Cópia de ${copia.config.nomeEscola}`,
    },
    registros: copia.registros,
    emails: copia.emails,
    materias: copia.materias,
    indisponibilidades: copia.indisponibilidades,
    cargaAlvo: copia.cargaAlvo,
    feriados: copia.feriados,
    compromissos: copia.compromissos,
    controle: {},
    dispatchConfig: copia.dispatchConfig,
  });
}

/**
 * Remove uma escola. Se era a ativa, ativa a primeira restante. Se era a
 * última, entra o padrão EMPMC no lugar para o sistema nunca ficar sem
 * escola (a interface avisa isso na confirmação).
 */
export function removeEscola(
  state: EscolasState,
  id: string
): EscolasState {
  const restantes = state.escolas.filter((e) => e.id !== id);
  if (!restantes.length) {
    const padrao = createDefaultEscolaSalva();
    return { versao: 1, ativaId: padrao.id, escolas: [padrao] };
  }
  return {
    ...state,
    escolas: restantes,
    ativaId: restantes.some((e) => e.id === state.ativaId)
      ? state.ativaId
      : restantes[0].id,
  };
}

export interface BackupEscolaPayload {
  versao: 2;
  exportadoEm: string;
  escola: EscolaSalva;
  // Campos do backup antigo, para compatibilidade com versões anteriores.
  escolaConfig: EscolaConfig;
  materias: MateriaEntry[];
  indisponibilidades: IndisponibilidadeProfessor[];
  cargaAlvo: CargaAlvoEntry[];
  registros: RegistroAula[];
  emails: EmailEntry[];
  feriados: FeriadoItem[];
  compromissos: CompromissoItem[];
  controle: Record<string, ControleRegistro>;
  dispatchConfig: DispatchConfig;
}

export function buildBackupPayload(escola: EscolaSalva): BackupEscolaPayload {
  const copia = cloneEscolaSalva(escola);
  return {
    versao: 2,
    exportadoEm: new Date().toISOString(),
    escola: copia,
    escolaConfig: copia.config,
    materias: copia.materias,
    indisponibilidades: copia.indisponibilidades,
    cargaAlvo: copia.cargaAlvo,
    registros: copia.registros,
    emails: copia.emails,
    feriados: copia.feriados,
    compromissos: copia.compromissos,
    controle: copia.controle,
    dispatchConfig: copia.dispatchConfig,
  };
}

/**
 * Lê um backup (novo, antigo de escola única ou com várias escolas) e
 * devolve escolas prontas para entrar como NOVAS na lista, com ids novos,
 * sem sobrescrever nenhuma existente.
 */
export function parseBackupEscolas(payload: unknown): EscolaSalva[] {
  const raw = asRecord(payload);
  if (Array.isArray(raw.escolas) && raw.escolas.length) {
    return raw.escolas.map((item) =>
      sanitizeEscolaSalva(item, { forceNewId: true })
    );
  }
  if (raw.escola && typeof raw.escola === 'object') {
    const escolaRaw = asRecord(raw.escola);
    // Backup com o campo só no nível de cima também é preservado.
    return [
      sanitizeEscolaSalva(
        {
          ...escolaRaw,
          indisponibilidades:
            escolaRaw.indisponibilidades ?? raw.indisponibilidades,
          cargaAlvo: escolaRaw.cargaAlvo ?? raw.cargaAlvo,
          compromissos: escolaRaw.compromissos ?? raw.compromissos,
        },
        { forceNewId: true }
      ),
    ];
  }
  if (!Array.isArray(raw.registros)) {
    throw new Error('Arquivo sem a lista de aulas (registros).');
  }
  return [sanitizeEscolaSalva(raw, { forceNewId: true })];
}
