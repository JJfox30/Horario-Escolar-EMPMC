import {
  EscolaConfig,
  IndisponibilidadeProfessor,
  RegistroAula,
} from '../types/schedule';
import { nomeProfessorNorm } from './faltaSubstituicao';
import {
  ehRegistroFixo,
  professoresDaCelula,
} from './geradorHorario';
import { buildCellText, normalizar } from './scheduleParser';

/*
 * Indisponibilidade e preferências do Gerador (por escola).
 *
 * - Restrição DURA: o solver nunca aloca aula regular do professor num
 *   dia/horário marcado como indisponível.
 * - Bloco fixo existente citando o professor num horário indisponível é
 *   SINALIZADO (conflitosFixosComIndisponibilidade), nunca movido em
 *   silêncio — quem decide é o usuário (editar o bloco ou a marcação).
 * - Preferência SUAVE: "evitar último horário" por professor; o solver
 *   penaliza na fase suave, sem quebrar nenhuma restrição dura.
 *
 * Identidade é o nome sem a sigla da matéria ("CIE KÊNIA" = "KÊNIA"),
 * a mesma semântica do Gerador, dos conflitos e da grade por professor.
 */

export function chaveSlotIndisponivel(dia: string, horario: string): string {
  return `${dia.trim()}|${horario.trim()}`;
}

export function parseChaveSlot(
  chave: string
): { dia: string; horario: string } | null {
  const [dia, horario] = String(chave || '').split('|');
  if (!dia?.trim() || !horario?.trim()) return null;
  return { dia: dia.trim(), horario: horario.trim() };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/**
 * Limpa a lista vinda de armazenamento/backup: funde entradas do mesmo
 * professor, deduplica horários, descarta marcações vazias e — quando a
 * configuração da escola é informada — descarta dia/horário que não
 * existe nela, reescrevendo os demais com os nomes oficiais da config.
 */
export function sanitizeIndisponibilidades(
  value: unknown,
  config?: EscolaConfig
): IndisponibilidadeProfessor[] {
  if (!Array.isArray(value)) return [];
  const diaCanonico = new Map<string, string>();
  const horarioCanonico = new Map<string, string>();
  config?.dias.forEach((d) => diaCanonico.set(normalizar(d.nome), d.nome));
  config?.horarios.forEach((h) =>
    horarioCanonico.set(normalizar(h.rotulo), h.rotulo)
  );

  const porProfessor = new Map<string, IndisponibilidadeProfessor>();
  value.forEach((item) => {
    const raw = asRecord(item);
    const professor =
      typeof raw.professor === 'string'
        ? raw.professor.trim().replace(/\s+/g, ' ')
        : '';
    const identidade = nomeProfessorNorm(professor);
    if (!professor || !identidade) return;

    const slots = new Set<string>();
    if (Array.isArray(raw.slots)) {
      raw.slots.forEach((slotRaw) => {
        if (typeof slotRaw !== 'string') return;
        const parsed = parseChaveSlot(slotRaw);
        if (!parsed) return;
        if (config) {
          const dia = diaCanonico.get(normalizar(parsed.dia));
          const horario = horarioCanonico.get(normalizar(parsed.horario));
          if (!dia || !horario) return;
          slots.add(chaveSlotIndisponivel(dia, horario));
        } else {
          slots.add(chaveSlotIndisponivel(parsed.dia, parsed.horario));
        }
      });
    }
    const evitarUltimoHorario = raw.evitarUltimoHorario === true;

    const existente = porProfessor.get(identidade);
    if (existente) {
      slots.forEach((s) => {
        if (!existente.slots.includes(s)) existente.slots.push(s);
      });
      if (evitarUltimoHorario) existente.evitarUltimoHorario = true;
    } else {
      porProfessor.set(identidade, {
        professor,
        slots: Array.from(slots),
        ...(evitarUltimoHorario ? { evitarUltimoHorario: true } : {}),
      });
    }
  });

  return Array.from(porProfessor.values())
    .filter((entry) => entry.slots.length > 0 || entry.evitarUltimoHorario)
    .sort((a, b) => a.professor.localeCompare(b.professor, 'pt-BR'));
}

export function entradaDoProfessor(
  lista: IndisponibilidadeProfessor[],
  professor: string
): IndisponibilidadeProfessor | null {
  const identidade = nomeProfessorNorm(professor);
  if (!identidade) return null;
  return (
    lista.find((entry) => nomeProfessorNorm(entry.professor) === identidade) ||
    null
  );
}

export function estaIndisponivel(
  lista: IndisponibilidadeProfessor[],
  professor: string,
  dia: string,
  horario: string
): boolean {
  const entrada = entradaDoProfessor(lista, professor);
  if (!entrada) return false;
  const chave = normalizar(chaveSlotIndisponivel(dia, horario));
  return entrada.slots.some((s) => normalizar(s) === chave);
}

/** Marca/desmarca um dia/horário do professor. Não altera a lista dada. */
export function alternarSlotIndisponivel(
  lista: IndisponibilidadeProfessor[],
  professor: string,
  dia: string,
  horario: string
): IndisponibilidadeProfessor[] {
  const rotulo = professor.trim().replace(/\s+/g, ' ');
  const identidade = nomeProfessorNorm(rotulo);
  if (!rotulo || !identidade) return lista;
  const chave = chaveSlotIndisponivel(dia, horario);
  const chaveNorm = normalizar(chave);

  let achou = false;
  const next = lista.map((entry) => {
    if (nomeProfessorNorm(entry.professor) !== identidade) return entry;
    achou = true;
    const jaTem = entry.slots.some((s) => normalizar(s) === chaveNorm);
    return {
      ...entry,
      slots: jaTem
        ? entry.slots.filter((s) => normalizar(s) !== chaveNorm)
        : [...entry.slots, chave],
    };
  });
  if (!achou) next.push({ professor: rotulo, slots: [chave] });
  return sanitizeIndisponibilidades(next);
}

/** Marca/desmarca o dia inteiro (todos os horários da configuração). */
export function alternarDiaIndisponivel(
  lista: IndisponibilidadeProfessor[],
  professor: string,
  config: EscolaConfig,
  dia: string
): IndisponibilidadeProfessor[] {
  const rotulo = professor.trim().replace(/\s+/g, ' ');
  const identidade = nomeProfessorNorm(rotulo);
  if (!rotulo || !identidade) return lista;
  const chavesDia = config.horarios.map((h) =>
    chaveSlotIndisponivel(dia, h.rotulo)
  );
  const entrada = entradaDoProfessor(lista, rotulo);
  const diaInteiroMarcado = chavesDia.every((chave) =>
    entrada?.slots.some((s) => normalizar(s) === normalizar(chave))
  );

  let achou = false;
  const next = lista.map((entry) => {
    if (nomeProfessorNorm(entry.professor) !== identidade) return entry;
    achou = true;
    const foraDoDia = entry.slots.filter(
      (s) =>
        !chavesDia.some((chave) => normalizar(chave) === normalizar(s))
    );
    return {
      ...entry,
      slots: diaInteiroMarcado ? foraDoDia : [...foraDoDia, ...chavesDia],
    };
  });
  if (!achou && !diaInteiroMarcado) {
    next.push({ professor: rotulo, slots: chavesDia });
  }
  return sanitizeIndisponibilidades(next);
}

export function definirEvitarUltimoHorario(
  lista: IndisponibilidadeProfessor[],
  professor: string,
  evitar: boolean
): IndisponibilidadeProfessor[] {
  const rotulo = professor.trim().replace(/\s+/g, ' ');
  const identidade = nomeProfessorNorm(rotulo);
  if (!rotulo || !identidade) return lista;
  let achou = false;
  const next = lista.map((entry) => {
    if (nomeProfessorNorm(entry.professor) !== identidade) return entry;
    achou = true;
    const copia = { ...entry };
    if (evitar) copia.evitarUltimoHorario = true;
    else delete copia.evitarUltimoHorario;
    return copia;
  });
  if (!achou && evitar) {
    next.push({ professor: rotulo, slots: [], evitarUltimoHorario: true });
  }
  return sanitizeIndisponibilidades(next);
}

export function limparIndisponibilidadeProfessor(
  lista: IndisponibilidadeProfessor[],
  professor: string
): IndisponibilidadeProfessor[] {
  const identidade = nomeProfessorNorm(professor);
  return lista.filter(
    (entry) => nomeProfessorNorm(entry.professor) !== identidade
  );
}

/**
 * Ao renomear um professor, a marcação acompanha o novo nome (fundindo
 * com a do destino, se já existir) — nada se perde na edição do cadastro.
 */
export function renomearProfessorIndisponibilidade(
  lista: IndisponibilidadeProfessor[],
  nomeAntigo: string,
  nomeNovo: string
): IndisponibilidadeProfessor[] {
  const identidadeAntiga = nomeProfessorNorm(nomeAntigo);
  const rotuloNovo = nomeNovo.trim().replace(/\s+/g, ' ');
  if (!identidadeAntiga || !rotuloNovo) return lista;
  return sanitizeIndisponibilidades(
    lista.map((entry) =>
      nomeProfessorNorm(entry.professor) === identidadeAntiga
        ? { ...entry, professor: rotuloNovo }
        : entry
    )
  );
}

/**
 * Converte para o formato do solver: professor normalizado (sem sigla)
 * -> índice do slot (dia * nHorários + horário) -> true.
 */
export function mapaIndisponibilidadesSolver(
  config: EscolaConfig,
  lista: IndisponibilidadeProfessor[]
): Record<string, Record<number, boolean>> {
  const mapa: Record<string, Record<number, boolean>> = {};
  const nHor = config.horarios.length;
  lista.forEach((entry) => {
    const identidade = nomeProfessorNorm(entry.professor);
    if (!identidade) return;
    entry.slots.forEach((chave) => {
      const parsed = parseChaveSlot(chave);
      if (!parsed) return;
      const di = config.dias.findIndex(
        (d) => normalizar(d.nome) === normalizar(parsed.dia)
      );
      const hi = config.horarios.findIndex(
        (h) => normalizar(h.rotulo) === normalizar(parsed.horario)
      );
      if (di < 0 || hi < 0) return;
      mapa[identidade] = mapa[identidade] || {};
      mapa[identidade][di * nHor + hi] = true;
    });
  });
  return mapa;
}

/** Professores (normalizados, sem sigla) que preferem evitar o último horário. */
export function preferenciasEvitarUltimoHorario(
  lista: IndisponibilidadeProfessor[]
): Record<string, boolean> {
  const preferencias: Record<string, boolean> = {};
  lista.forEach((entry) => {
    if (!entry.evitarUltimoHorario) return;
    const identidade = nomeProfessorNorm(entry.professor);
    if (identidade) preferencias[identidade] = true;
  });
  return preferencias;
}

export interface ConflitoFixoIndisponibilidade {
  professor: string;
  dia: string;
  horario: string;
  turma: string;
  texto: string;
}

/**
 * Blocos fixos existentes que citam um professor num dia/horário marcado
 * como indisponível. Apenas sinaliza: o gerador preserva o bloco onde
 * está e a prévia não pode ser aplicada até resolver (editar o bloco na
 * grade ou retirar a marcação).
 */
export function conflitosFixosComIndisponibilidade(
  registros: RegistroAula[],
  lista: IndisponibilidadeProfessor[]
): ConflitoFixoIndisponibilidade[] {
  if (!lista.length) return [];
  const conflitos: ConflitoFixoIndisponibilidade[] = [];
  registros.forEach((registro) => {
    if (!ehRegistroFixo(registro)) return;
    const texto = buildCellText(
      registro.professor,
      registro.salaRef,
      registro.tipo,
      registro.textoOriginal
    );
    professoresDaCelula(texto).forEach((citadoNorm) => {
      const entrada = lista.find(
        (entry) => nomeProfessorNorm(entry.professor) === citadoNorm
      );
      if (!entrada) return;
      if (
        estaIndisponivel(lista, entrada.professor, registro.dia, registro.horario)
      ) {
        conflitos.push({
          professor: entrada.professor,
          dia: registro.dia,
          horario: registro.horario,
          turma: registro.turma,
          texto,
        });
      }
    });
  });
  return conflitos;
}

export function resumoIndisponibilidades(
  lista: IndisponibilidadeProfessor[]
): { professores: number; horariosMarcados: number; preferencias: number } {
  return {
    professores: lista.length,
    horariosMarcados: lista.reduce((s, entry) => s + entry.slots.length, 0),
    preferencias: lista.filter((entry) => entry.evitarUltimoHorario).length,
  };
}
