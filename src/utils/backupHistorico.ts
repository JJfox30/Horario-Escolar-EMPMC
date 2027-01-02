import { EscolaSalva, EscolasState } from '../types/schedule';
import {
  cloneEscolaSalva,
  sanitizeEscolaSalva,
  StorageLike,
} from './escolasStore';

/**
 * Backup automático e histórico de versões (snapshots locais).
 *
 * Antes de cada ação que substitui/apaga dados em lote (aplicar a prévia
 * do Gerador, importar horário/backup/planilha, aplicar uma troca, salvar
 * configurações removendo aulas, excluir uma escola, restaurar a grade
 * original), o estado atual da escola é guardado como uma versão neste
 * navegador. Ao abrir o sistema, se a escola mudou desde a última versão,
 * entra também uma versão periódica (no máximo uma por dia por escola).
 *
 * Limites para não estourar o localStorage: no máximo
 * MAX_SNAPSHOTS_POR_ESCOLA versões por escola, MAX_SNAPSHOTS_TOTAL no
 * total e um teto de tamanho serializado; a poda apaga sempre as mais
 * antigas. Se mesmo assim a gravação falhar (quota cheia), as versões
 * mais antigas vão sendo descartadas e a gravação é tentada de novo —
 * em último caso o histórico fica só na memória da sessão e o app segue
 * funcionando, sem quebrar a ação que o usuário pediu.
 *
 * Restaurar uma versão nunca apaga o histórico: antes de restaurar, o
 * estado atual da escola-alvo vira uma nova versão ("antes de
 * restaurar"), então dá para voltar atrás da restauração também. O
 * "desfazer última ação" restaura a versão mais recente da escola ativa
 * cujo conteúdo difere do atual.
 */

export const HISTORICO_STORAGE_KEY = 'horario_escolar_historico_v1';
export const MAX_SNAPSHOTS_POR_ESCOLA = 10;
export const MAX_SNAPSHOTS_TOTAL = 30;
/** Teto do histórico serializado (~1,2 MB de texto no localStorage). */
export const MAX_HISTORICO_BYTES = 1_200_000;

export type MotivoSnapshot =
  | 'gerador'
  | 'importar-horario'
  | 'importar-backup'
  | 'importar-planilha'
  | 'troca'
  | 'salvar-configuracoes'
  | 'excluir-escola'
  | 'restaurar-grade-original'
  | 'antes-restaurar'
  | 'antes-desfazer'
  | 'periodico'
  | 'manual';

export const MOTIVO_SNAPSHOT_LABEL: Record<MotivoSnapshot, string> = {
  gerador: 'Antes de aplicar a grade do Gerador',
  'importar-horario': 'Antes de importar horário (substituir grade)',
  'importar-backup': 'Antes de importar backup JSON',
  'importar-planilha': 'Antes de importar da planilha',
  troca: 'Antes de aplicar troca de aulas',
  'salvar-configuracoes':
    'Antes de salvar configurações removendo aulas',
  'excluir-escola': 'Antes de excluir a escola',
  'restaurar-grade-original': 'Antes de restaurar a grade original',
  'antes-restaurar': 'Estado atual antes de restaurar uma versão',
  'antes-desfazer': 'Estado atual antes de desfazer',
  periodico: 'Backup automático do dia (ao abrir)',
  manual: 'Backup manual',
};

export interface SnapshotEscola {
  id: string;
  escolaId: string;
  /** Nome/ano no momento do snapshot (a escola pode ter sido excluída). */
  escolaNome: string;
  anoLetivo: number;
  criadoEm: string; // ISO
  motivo: MotivoSnapshot;
  escola: EscolaSalva;
}

export interface HistoricoStorageLike extends StorageLike {
  removeItem?: (key: string) => void;
}

export interface HistoricoLimits {
  maxPorEscola: number;
  maxTotal: number;
  maxBytes: number;
}

export const DEFAULT_HISTORICO_LIMITS: HistoricoLimits = {
  maxPorEscola: MAX_SNAPSHOTS_POR_ESCOLA,
  maxTotal: MAX_SNAPSHOTS_TOTAL,
  maxBytes: MAX_HISTORICO_BYTES,
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function newSnapshotId(): string {
  const cryptoRef = globalThis.crypto;
  if (cryptoRef && typeof cryptoRef.randomUUID === 'function') {
    return `versao-${cryptoRef.randomUUID()}`;
  }
  return `versao-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const MOTIVOS = Object.keys(MOTIVO_SNAPSHOT_LABEL) as MotivoSnapshot[];

export function createSnapshot(
  escola: EscolaSalva,
  motivo: MotivoSnapshot,
  agora: Date = new Date()
): SnapshotEscola {
  const copia = cloneEscolaSalva(escola);
  return {
    id: newSnapshotId(),
    escolaId: copia.id,
    escolaNome: copia.config.nomeEscola,
    anoLetivo: copia.config.anoLetivo,
    criadoEm: agora.toISOString(),
    motivo,
    escola: copia,
  };
}

/** Conteúdo comparável da escola, sem o carimbo de atualização. */
function conteudoEscola(escola: EscolaSalva): string {
  const { atualizadoEm: _ignorado, ...resto } = escola;
  return JSON.stringify(resto);
}

export function escolasConteudoIgual(
  a: EscolaSalva,
  b: EscolaSalva
): boolean {
  return conteudoEscola(a) === conteudoEscola(b);
}

function ordenarRecentesPrimeiro(
  snapshots: SnapshotEscola[]
): SnapshotEscola[] {
  return [...snapshots].sort((a, b) =>
    b.criadoEm.localeCompare(a.criadoEm)
  );
}

export function tamanhoSerializado(snapshots: SnapshotEscola[]): number {
  return JSON.stringify({ versao: 1, snapshots }).length;
}

/**
 * Poda o histórico respeitando os limites, sempre descartando as versões
 * mais antigas primeiro. A versão mais recente de todas nunca é podada
 * por tamanho (se ela sozinha passar do teto, quem resolve é a tentativa
 * de gravação com quota).
 */
export function pruneSnapshots(
  snapshots: SnapshotEscola[],
  limits: HistoricoLimits = DEFAULT_HISTORICO_LIMITS
): SnapshotEscola[] {
  const recentes = ordenarRecentesPrimeiro(snapshots);
  const porEscola = new Map<string, number>();
  let kept = recentes.filter((snapshot) => {
    const count = (porEscola.get(snapshot.escolaId) || 0) + 1;
    porEscola.set(snapshot.escolaId, count);
    return count <= limits.maxPorEscola;
  });
  kept = kept.slice(0, limits.maxTotal);
  while (kept.length > 1 && tamanhoSerializado(kept) > limits.maxBytes) {
    kept = kept.slice(0, -1); // fora a mais antiga
  }
  return kept;
}

export function sanitizeSnapshots(value: unknown): SnapshotEscola[] {
  const raw = asRecord(value);
  const lista = Array.isArray(raw.snapshots)
    ? raw.snapshots
    : Array.isArray(value)
      ? value
      : [];
  const snapshots: SnapshotEscola[] = [];
  lista.forEach((item) => {
    const entry = asRecord(item);
    if (!entry.escola || typeof entry.escola !== 'object') return;
    const escola = sanitizeEscolaSalva(entry.escola);
    const motivo = MOTIVOS.includes(entry.motivo as MotivoSnapshot)
      ? (entry.motivo as MotivoSnapshot)
      : 'manual';
    const criadoEm =
      typeof entry.criadoEm === 'string' &&
      !Number.isNaN(Date.parse(entry.criadoEm))
        ? entry.criadoEm
        : escola.atualizadoEm;
    snapshots.push({
      id:
        typeof entry.id === 'string' && entry.id
          ? entry.id
          : newSnapshotId(),
      escolaId: escola.id,
      escolaNome: escola.config.nomeEscola,
      anoLetivo: escola.config.anoLetivo,
      criadoEm,
      motivo,
      escola,
    });
  });
  return pruneSnapshots(snapshots);
}

export function loadHistorico(
  storage: HistoricoStorageLike
): SnapshotEscola[] {
  try {
    const raw = storage.getItem(HISTORICO_STORAGE_KEY);
    if (!raw) return [];
    return sanitizeSnapshots(JSON.parse(raw));
  } catch {
    return [];
  }
}

export interface SaveHistoricoResult {
  ok: boolean;
  /** Versões que ficaram (já podadas), mesmo se a gravação falhou. */
  snapshots: SnapshotEscola[];
  /** Quantas versões antigas foram descartadas para caber. */
  podados: number;
  erro?: string;
}

/**
 * Grava o histórico podado. Com a quota cheia, descarta as versões mais
 * antigas uma a uma e tenta de novo; se nem uma única versão couber,
 * devolve ok=false sem lançar — o app continua e o histórico segue na
 * memória até fechar a aba.
 */
export function saveHistorico(
  storage: HistoricoStorageLike,
  snapshots: SnapshotEscola[],
  limits: HistoricoLimits = DEFAULT_HISTORICO_LIMITS
): SaveHistoricoResult {
  let kept = pruneSnapshots(snapshots, limits);
  let podados = snapshots.length - kept.length;
  for (;;) {
    try {
      storage.setItem(
        HISTORICO_STORAGE_KEY,
        JSON.stringify({ versao: 1, snapshots: kept })
      );
      return { ok: true, snapshots: kept, podados };
    } catch (err) {
      if (kept.length === 0) {
        return {
          ok: false,
          snapshots: kept,
          podados,
          erro:
            err instanceof Error
              ? err.message
              : 'Armazenamento local indisponível.',
        };
      }
      kept = kept.slice(0, -1);
      podados += 1;
    }
  }
}

export interface AddSnapshotResult extends SaveHistoricoResult {
  snapshot: SnapshotEscola;
}

/** Cria, adiciona, poda e grava uma versão do estado atual da escola. */
export function addSnapshot(
  storage: HistoricoStorageLike,
  snapshots: SnapshotEscola[],
  escola: EscolaSalva,
  motivo: MotivoSnapshot,
  agora: Date = new Date(),
  limits: HistoricoLimits = DEFAULT_HISTORICO_LIMITS
): AddSnapshotResult {
  const snapshot = createSnapshot(escola, motivo, agora);
  const saved = saveHistorico(storage, [snapshot, ...snapshots], limits);
  return { ...saved, snapshot };
}

function dataLocalISO(data: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${data.getFullYear()}-${pad(data.getMonth() + 1)}-${pad(data.getDate())}`;
}

/**
 * Backup periódico ao abrir: só se a escola mudou desde a versão mais
 * recente dela e ainda não houve backup periódico hoje (máx. 1/dia).
 * Escola sem nenhuma versão ganha a primeira.
 */
export function deveCriarSnapshotPeriodico(
  snapshots: SnapshotEscola[],
  escola: EscolaSalva,
  agora: Date = new Date()
): boolean {
  const daEscola = ordenarRecentesPrimeiro(
    snapshots.filter((s) => s.escolaId === escola.id)
  );
  if (!daEscola.length) return true;
  if (escolasConteudoIgual(daEscola[0].escola, escola)) return false;
  const hoje = dataLocalISO(agora);
  const periodicoHoje = daEscola.some(
    (s) =>
      s.motivo === 'periodico' &&
      dataLocalISO(new Date(s.criadoEm)) === hoje
  );
  return !periodicoHoje;
}

/**
 * Versão que o "desfazer última ação" restaura: a mais recente da escola
 * ativa cujo conteúdo difere do estado atual (versões idênticas ao atual
 * não desfazem nada e são puladas).
 */
export function proximoDesfazer(
  snapshots: SnapshotEscola[],
  escolaAtual: EscolaSalva
): SnapshotEscola | null {
  const daEscola = ordenarRecentesPrimeiro(
    snapshots.filter((s) => s.escolaId === escolaAtual.id)
  );
  return (
    daEscola.find(
      (s) => !escolasConteudoIgual(s.escola, escolaAtual)
    ) || null
  );
}

/**
 * Aplica a restauração sobre a lista de escolas: se a escola da versão
 * ainda existe, o conteúdo dela é substituído e ela vira a ativa; se foi
 * excluída, ela volta para a lista (mesmo id) já ativa. As demais
 * escolas e o histórico não são tocados.
 */
export function planejarRestauracao(
  state: EscolasState,
  snapshot: SnapshotEscola
): EscolasState {
  const restaurada = cloneEscolaSalva(snapshot.escola);
  restaurada.atualizadoEm = new Date().toISOString();
  const existe = state.escolas.some((e) => e.id === restaurada.id);
  return {
    ...state,
    ativaId: restaurada.id,
    escolas: existe
      ? state.escolas.map((e) => (e.id === restaurada.id ? restaurada : e))
      : [...state.escolas, restaurada],
  };
}

/** Linhas de impacto para a confirmação de restaurar/desfazer. */
export function resumoImpactoRestauracao(
  atual: EscolaSalva | null,
  snapshot: SnapshotEscola
): string[] {
  const alvo = snapshot.escola;
  const linhas: string[] = [
    `Versão de ${formatarDataHora(snapshot.criadoEm)} — ${MOTIVO_SNAPSHOT_LABEL[snapshot.motivo]}.`,
  ];
  if (!atual) {
    linhas.push(
      `A escola ${alvo.config.nomeEscola} ${alvo.config.anoLetivo} não está mais na lista: ela será recriada com ${alvo.registros.length} aula(s) e ativada.`,
      'As outras escolas salvas não são alteradas.'
    );
    return linhas;
  }
  const seta = (rotulo: string, antes: number, depois: number) =>
    `${rotulo}: ${antes} → ${depois}${antes === depois ? ' (sem mudança)' : ''}`;
  linhas.push(
    `Escola: ${atual.config.nomeEscola} ${atual.config.anoLetivo} → ${alvo.config.nomeEscola} ${alvo.config.anoLetivo}`,
    seta('Aulas na grade', atual.registros.length, alvo.registros.length),
    seta(
      'Professores cadastrados',
      atual.emails.length,
      alvo.emails.length
    ),
    seta('Turmas', atual.config.turmas.length, alvo.config.turmas.length),
    seta('Dias', atual.config.dias.length, alvo.config.dias.length),
    seta(
      'Horários',
      atual.config.horarios.length,
      alvo.config.horarios.length
    ),
    seta('Matérias', atual.materias.length, alvo.materias.length),
    seta(
      'Indisponibilidades',
      atual.indisponibilidades.length,
      alvo.indisponibilidades.length
    ),
    seta('Carga-alvo', atual.cargaAlvo.length, alvo.cargaAlvo.length),
    seta('Calendário', atual.feriados.length, alvo.feriados.length),
    seta(
      'Compromissos',
      atual.compromissos?.length || 0,
      alvo.compromissos?.length || 0
    ),
    'O estado atual vira uma nova versão no histórico antes de restaurar, então dá para voltar atrás.'
  );
  return linhas;
}

export function formatarDataHora(iso: string): string {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return iso;
  return data.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
