import { EscolaConfig, RegistroAula } from '../types/schedule';
import {
  buildCellText,
  capitalize,
  getHorarioAula,
  getLabelDia,
  normalizar,
  ordemDiaIndex,
} from './scheduleParser';

/*
 * Gerador automático de grade (integração do protótipo validado com os
 * dados reais da EMPMC: 175/175 aulas regulares, zero conflito duro).
 *
 * Modelo derivado da grade atual da escola ativa:
 * - Blocos fixos (vivência, conexão, pré-médio, GC/MU/IC, clubes etc.)
 *   ficam exatamente onde estão e ocupam professor/sala naquele horário.
 * - Aulas regulares viram itens (turma + professor + sala temática modal)
 *   com a carga semanal contada da grade atual — nada é inventado.
 * - O solver (min-conflicts com reinícios e semente) permuta as aulas de
 *   cada turma entre seus horários livres até zerar os conflitos duros:
 *   professor em duas turmas, sala em duas turmas (inclusive contra bloco
 *   fixo), indisponibilidade e déficit de aulas geminadas detectadas.
 * - Depois, uma fase suave reduz janelas dos professores sem quebrar
 *   nenhuma restrição dura.
 *
 * O resultado é uma PRÉVIA: este módulo nunca altera a grade atual.
 */

const PREFIXOS_FIXOS = [
  'VIVENCIA',
  'CONEXAO',
  'PRE-MEDIO',
  'PRE MEDIO',
  'IC -',
  'IC-',
  'GC ',
  'GC,',
  'MU -',
  'MU-',
  'CLUBE',
  'ARTE QUE CONTA',
  'CULTURA HIP-HOP',
  'CULTURA HIP HOP',
  'INTERVALO',
  'ALMOCO',
];

const PREFIXOS_COLETIVOS = [
  'VIVENCIA',
  'CONEXAO',
  'CLUBE',
  'ARTE QUE CONTA',
  'CULTURA HIP-HOP',
  'CULTURA HIP HOP',
  'INTERVALO',
  'ALMOCO',
];

export function ehBlocoFixoTexto(texto: string): boolean {
  const v = normalizar(String(texto || '').replace(/\s*\([^)]*\)/g, '').trim());
  return PREFIXOS_FIXOS.some((t) => v === t || v.indexOf(t) === 0);
}

export function ehRegistroFixo(registro: RegistroAula): boolean {
  if (registro.tipo !== 'regular') return true;
  return ehBlocoFixoTexto(
    buildCellText(
      registro.professor,
      registro.salaRef,
      registro.tipo,
      registro.textoOriginal
    )
  );
}

/** Professores citados numa célula (normalizados, sem acento). */
export function professoresDaCelula(texto: string): string[] {
  const base = String(texto || '')
    .replace(/\s*\([^)]*\)\s*$/, '')
    .trim();
  const v = normalizar(base);
  if (
    PREFIXOS_COLETIVOS.some(
      (p) => v === p || v.indexOf(p + ' ') === 0 || v.indexOf(p + '-') === 0
    )
  ) {
    return [];
  }
  if (/^(MU|GC|IC)(?:\s|$|-|,|:)/.test(v)) {
    const rest = v.replace(/^(MU|GC|IC)\s*[-,:]?\s*/, '').trim();
    if (!rest) return [];
    return rest
      .split(/\s*(?:,|\/|\s+E\s+|\s+-\s+)\s*/g)
      .map((x) => x.trim())
      .filter((x) => x.length >= 2);
  }
  const partes = v.split(/\s+/);
  return partes.length > 1 ? [partes.slice(1).join(' ')] : [v];
}

export interface ItemGerador {
  id: number;
  turma: string;
  disciplina: string;
  professor: string;
  rotulo: string;
  sala: string;
  quantidade: number;
  geminadasDetectadas: number;
  slotsAtuais: number[];
}

export interface ModeloGerador {
  turmas: string[];
  dias: string[];
  horarios: string[];
  nHor: number;
  nSlots: number;
  /** turma|slot -> registro fixo original (preservado como está) */
  fixos: Record<string, RegistroAula>;
  /** turma -> slots livres para aulas regulares */
  livres: Record<string, number[]>;
  itens: ItemGerador[];
  professores: string[];
  profFixoOcupado: Record<number, Record<string, string>>;
  salaFixaOcupada: Record<number, Record<string, string>>;
  totalFixos: number;
}

export interface ChoqueSala {
  dia: string;
  horario: string;
  sala: string;
  turmas: string[];
  aulas: string[];
}

export interface ConflitoGrade {
  id: string;
  tipo: 'professor' | 'sala';
  recurso: string;
  dia: string;
  diaLabel: string;
  horario: string;
  faixa: string;
  ocorrencias: RegistroAula[];
}

/**
 * Conflitos da grade informada, na mesma semântica do Gerador: professor
 * (inclusive citado em bloco fixo MU/GC/IC/pré-médio) ou sala em 2+ turmas
 * no mesmo dia/horário. Blocos coletivos (vivência, conexão, clube etc.)
 * não ocupam professor. Apenas sinaliza — nunca corrige silenciosamente.
 * É a detecção única usada pela aba Grade, pela auditoria e pelo Gerador.
 */
export function detectarConflitosGrade(
  registros: RegistroAula[]
): ConflitoGrade[] {
  const porSlot = new Map<
    string,
    { dia: string; horario: string; itens: RegistroAula[] }
  >();
  registros.forEach((r) => {
    const dia = r.dia.trim();
    const horario = r.horario.trim();
    if (!dia || !horario) return;
    const chave = `${normalizar(dia)}|${normalizar(horario)}`;
    const slot = porSlot.get(chave) || { dia, horario, itens: [] };
    slot.itens.push(r);
    porSlot.set(chave, slot);
  });

  const conflitos: ConflitoGrade[] = [];
  porSlot.forEach((slot, slotChave) => {
    const tempo = getHorarioAula(slot.horario);
    const faixa = tempo.inicio !== '--:--' ? `${tempo.inicio}–${tempo.fim}` : '';
    const diaLabel = getLabelDia(slot.dia);

    const porProfessor = new Map<string, RegistroAula[]>();
    slot.itens.forEach((r) => {
      const texto = buildCellText(
        r.professor,
        r.salaRef,
        r.tipo,
        r.textoOriginal
      );
      professoresDaCelula(texto).forEach((professor) => {
        const lista = porProfessor.get(professor) || [];
        if (!lista.some((o) => o.turma.trim() === r.turma.trim())) {
          lista.push(r);
        }
        porProfessor.set(professor, lista);
      });
    });
    porProfessor.forEach((ocorrencias, professor) => {
      if (new Set(ocorrencias.map((o) => o.turma.trim())).size < 2) return;
      conflitos.push({
        id: `prof-${slotChave}-${professor}`,
        tipo: 'professor',
        recurso: `Prof. ${capitalize(professor)}`,
        dia: slot.dia,
        diaLabel,
        horario: slot.horario,
        faixa,
        ocorrencias,
      });
    });

    const porSala = new Map<string, { sala: string; itens: RegistroAula[] }>();
    slot.itens.forEach((r) => {
      const sala = String(r.salaRef || '').trim();
      if (!sala) return;
      const chave = normalizar(sala);
      const grupo = porSala.get(chave) || { sala, itens: [] };
      if (!grupo.itens.some((o) => o.turma.trim() === r.turma.trim())) {
        grupo.itens.push(r);
      }
      porSala.set(chave, grupo);
    });
    porSala.forEach((grupo, salaNorm) => {
      if (new Set(grupo.itens.map((o) => o.turma.trim())).size < 2) return;
      conflitos.push({
        id: `sala-${slotChave}-${salaNorm}`,
        tipo: 'sala',
        recurso: grupo.sala,
        dia: slot.dia,
        diaLabel,
        horario: slot.horario,
        faixa,
        ocorrencias: grupo.itens,
      });
    });
  });

  return conflitos.sort((a, b) => {
    const da = ordemDiaIndex(a.dia);
    const db = ordemDiaIndex(b.dia);
    if (da !== db) return da - db;
    const horario = a.horario.localeCompare(b.horario, 'pt-BR', {
      numeric: true,
    });
    if (horario !== 0) return horario;
    if (a.tipo !== b.tipo) return a.tipo === 'professor' ? -1 : 1;
    return a.recurso.localeCompare(b.recurso, 'pt-BR');
  });
}

/**
 * Choques de sala da grade informada: mesma sala em 2+ turmas no mesmo
 * dia/horário. Apenas sinaliza — nunca corrige silenciosamente.
 */
export function detectarChoquesSala(registros: RegistroAula[]): ChoqueSala[] {
  return detectarConflitosGrade(registros)
    .filter((c) => c.tipo === 'sala')
    .map((c) => ({
      dia: c.dia,
      horario: c.horario,
      sala: c.recurso,
      turmas: [...new Set(c.ocorrencias.map((r) => r.turma))],
      aulas: c.ocorrencias.map(
        (r) =>
          `${r.turma}: ${buildCellText(r.professor, r.salaRef, r.tipo, r.textoOriginal)}`
      ),
    }));
}

export function construirModeloGerador(
  config: EscolaConfig,
  registros: RegistroAula[]
): ModeloGerador {
  const turmas = config.turmas.map((t) => t.nome);
  const dias = config.dias.map((d) => d.nome);
  const horarios = config.horarios.map((h) => h.rotulo);
  const nHor = horarios.length;
  const nSlots = dias.length * nHor;
  const slotDe = (dia: string, horario: string) => {
    const di = dias.findIndex((d) => normalizar(d) === normalizar(dia));
    const hi = horarios.findIndex(
      (h) => normalizar(h) === normalizar(horario)
    );
    return di < 0 || hi < 0 ? -1 : di * nHor + hi;
  };
  const turmaConfigurada = (turma: string) =>
    turmas.find((t) => normalizar(t) === normalizar(turma)) || null;

  const fixos: Record<string, RegistroAula> = {};
  const profFixoOcupado: Record<number, Record<string, string>> = {};
  const salaFixaOcupada: Record<number, Record<string, string>> = {};
  const itensMap = new Map<string, ItemGerador & { salasContagem: Record<string, number> }>();
  const itens: (ItemGerador & { salasContagem: Record<string, number> })[] = [];
  let totalFixos = 0;

  registros.forEach((registro) => {
    const turma = turmaConfigurada(registro.turma);
    const slot = slotDe(registro.dia, registro.horario);
    if (!turma || slot < 0) return;
    const texto = buildCellText(
      registro.professor,
      registro.salaRef,
      registro.tipo,
      registro.textoOriginal
    );
    if (ehRegistroFixo(registro)) {
      fixos[`${turma}|${slot}`] = registro;
      totalFixos++;
      professoresDaCelula(texto).forEach((p) => {
        profFixoOcupado[slot] = profFixoOcupado[slot] || {};
        profFixoOcupado[slot][p] = texto;
      });
      const sala = String(registro.salaRef || '').trim();
      if (sala) {
        salaFixaOcupada[slot] = salaFixaOcupada[slot] || {};
        salaFixaOcupada[slot][normalizar(sala)] = texto;
      }
      return;
    }
    const rotulo = registro.professor.trim();
    const chave = `${turma}|${normalizar(rotulo)}`;
    let item = itensMap.get(chave);
    if (!item) {
      const partes = rotulo.split(/\s+/);
      item = {
        id: itens.length,
        turma,
        disciplina: partes[0] || rotulo,
        professor: partes.slice(1).join(' ') || rotulo,
        rotulo,
        sala: '',
        salasContagem: {},
        quantidade: 0,
        geminadasDetectadas: 0,
        slotsAtuais: [],
      };
      itensMap.set(chave, item);
      itens.push(item);
    }
    item.quantidade++;
    item.slotsAtuais.push(slot);
    const sala = String(registro.salaRef || '').trim();
    if (sala) item.salasContagem[sala] = (item.salasContagem[sala] || 0) + 1;
  });

  // Sala modal de cada item + geminadas detectadas (consecutivas no mesmo
  // dia, sem cruzar a virada de turno 5° -> 6° quando ela existe).
  const rotuloEh5 = (slot: number) => parseInt(horarios[slot % nHor], 10) === 5;
  itens.forEach((item) => {
    let melhor = '';
    let maior = -1;
    Object.entries(item.salasContagem).forEach(([sala, qtd]) => {
      if (qtd > maior) {
        maior = qtd;
        melhor = sala;
      }
    });
    item.sala = melhor;
    const set = new Set(item.slotsAtuais);
    let pares = 0;
    item.slotsAtuais.forEach((s) => {
      if (s % nHor + 1 < nHor && !rotuloEh5(s) && set.has(s + 1)) pares++;
    });
    item.geminadasDetectadas = pares;
  });

  const livres: Record<string, number[]> = {};
  turmas.forEach((turma) => {
    livres[turma] = [];
    for (let s = 0; s < nSlots; s++) {
      if (!fixos[`${turma}|${s}`]) livres[turma].push(s);
    }
  });

  const professores = [...new Set(itens.map((it) => it.professor))].sort((a, b) =>
    a.localeCompare(b, 'pt-BR')
  );

  return {
    turmas,
    dias,
    horarios,
    nHor,
    nSlots,
    fixos,
    livres,
    itens: itens.map(({ salasContagem: _ignored, ...item }) => item),
    professores,
    profFixoOcupado,
    salaFixaOcupada,
    totalFixos,
  };
}

export interface OpcoesGerador {
  seed?: number;
  tempoLimiteMs?: number;
  tempoSuaveMs?: number;
  /** professor normalizado -> slots indisponíveis (restrição dura) */
  indisponibilidades?: Record<string, Record<number, boolean>>;
  /**
   * professor normalizado -> prefere evitar o último horário do dia
   * (preferência suave: penaliza na fase suave, nunca quebra restrição dura)
   */
  evitarUltimoHorario?: Record<string, boolean>;
  /** itemId -> aulas/semana (padrão: carga atual derivada da grade) */
  quantidades?: Record<number, number>;
  /** itemId -> pares geminados exigidos (padrão: detectados) */
  geminadas?: Record<number, number>;
}

export interface CelulaGerada {
  tipo: 'regular' | 'fixo' | 'vazio';
  texto: string;
  item?: number;
}

export interface ConflitoFixoGerador {
  professor: string;
  dia: string;
  horario: string;
  turma: string;
  texto: string;
}

export interface ResultadoGerador {
  seed: number;
  /** turma|slot -> célula da prévia */
  grade: Record<string, CelulaGerada>;
  /** registros prontos para aplicar (fixos originais + regulares geradas) */
  registros: RegistroAula[];
  totalAulas: number;
  alocadas: number;
  naoAlocadas: {
    item: number;
    turma: string;
    motivo: string;
    /** Rótulo quando a aula nem virou item (ex.: carga-alvo sem professor). */
    rotulo?: string;
  }[];
  conflitosRestantes: {
    turma: string;
    rotulo: string;
    dia: string;
    horario: string;
    motivo: string;
  }[];
  /**
   * Blocos fixos citando professor em horário indisponível. O bloco é
   * preservado onde está (nunca movido em silêncio); enquanto houver
   * item aqui, a prévia não deve ser aplicada.
   */
  conflitosFixos: ConflitoFixoGerador[];
  /** Por que não zerou / o que impede, em linguagem direta. Vazio se zerou. */
  motivosInviabilidade: string[];
  /** Aulas regulares no último horário de quem pediu para evitar. */
  ultimosHorariosEvitaveis: number;
  custoDuro: number;
  reinicios: number;
  passos: number;
  tempoMs: number;
  janelas: number;
  geminadasExigidas: Record<number, number>;
}

function rngSemente(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface AulaSolver {
  id: number;
  item: number;
  turma: string;
  professorNorm: string;
  salaNorm: string;
  slot: number;
}

export function gerarHorario(
  modelo: ModeloGerador,
  opcoes: OpcoesGerador = {}
): ResultadoGerador {
  const seed = (opcoes.seed == null ? 2027 : opcoes.seed) >>> 0;
  const rng = rngSemente(seed);
  const tempoLimiteMs = opcoes.tempoLimiteMs || 4000;
  const inicio = Date.now();
  const indisp = opcoes.indisponibilidades || {};
  const quantidades = opcoes.quantidades || null;
  const gemReq = opcoes.geminadas || null;
  const nHor = modelo.nHor;

  let aulas: AulaSolver[] = [];
  const naoAlocadasPrevias: ResultadoGerador['naoAlocadas'] = [];
  const aulasPorTurma: Record<string, AulaSolver[]> = {};
  modelo.turmas.forEach((t) => {
    aulasPorTurma[t] = [];
  });
  modelo.itens.forEach((item) => {
    const q =
      quantidades && quantidades[item.id] != null
        ? quantidades[item.id]
        : item.quantidade;
    const total = Math.max(0, Math.floor(q));
    for (let i = 0; i < total; i++) {
      const aula: AulaSolver = {
        id: aulas.length,
        item: item.id,
        turma: item.turma,
        professorNorm: normalizar(item.professor),
        salaNorm: normalizar(item.sala),
        slot: -1,
      };
      aulas.push(aula);
      aulasPorTurma[item.turma].push(aula);
    }
  });
  // Turma com mais aulas que horários livres: o excesso fica de fora e é
  // relatado, nunca descartado em silêncio.
  modelo.turmas.forEach((turma) => {
    const vagas = modelo.livres[turma].length;
    while (aulasPorTurma[turma].length > vagas) {
      let idxRemover = 0;
      let melhorChave = -Infinity;
      aulasPorTurma[turma].forEach((aula, i) => {
        const item = modelo.itens[aula.item];
        const qtdItem = aulasPorTurma[turma].filter(
          (x) => x.item === aula.item
        ).length;
        const chave = (qtdItem - item.quantidade) * 100 + qtdItem;
        if (chave > melhorChave) {
          melhorChave = chave;
          idxRemover = i;
        }
      });
      const removida = aulasPorTurma[turma].splice(idxRemover, 1)[0];
      naoAlocadasPrevias.push({
        item: removida.item,
        turma,
        motivo: `Turma ${turma} tem mais aulas cadastradas do que horários livres (${vagas}).`,
      });
      aulas[removida.id] = null as unknown as AulaSolver;
    }
  });
  aulas = aulas.filter(Boolean);
  aulas.forEach((aula, i) => {
    aula.id = i;
  });
  modelo.turmas.forEach((turma) => {
    aulasPorTurma[turma] = aulas.filter((a) => a.turma === turma);
  });

  const gemExigidas: Record<number, number> = {};
  modelo.itens.forEach((item) => {
    const g =
      gemReq && gemReq[item.id] != null ? gemReq[item.id] : item.geminadasDetectadas;
    const q =
      quantidades && quantidades[item.id] != null
        ? quantidades[item.id]
        : item.quantidade;
    gemExigidas[item.id] = Math.max(
      0,
      Math.min(Math.floor(g), Math.floor(Math.max(0, q) / 2))
    );
  });

  let ocupante: Record<string, number> = {};
  const chaveTS = (turma: string, slot: number) => `${turma}|${slot}`;
  const embaralhar = <T,>(arr: T[]): T[] => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  function conflitosSlot(slot: number): number {
    const profCount: Record<string, number> = {};
    const salaCount: Record<string, number> = {};
    let c = 0;
    Object.keys(modelo.profFixoOcupado[slot] || {}).forEach((p) => {
      profCount[p] = 1;
    });
    Object.keys(modelo.salaFixaOcupada[slot] || {}).forEach((s) => {
      salaCount[s] = 1;
    });
    modelo.turmas.forEach((turma) => {
      const id = ocupante[chaveTS(turma, slot)];
      if (id == null || id < 0) return;
      const aula = aulas[id];
      profCount[aula.professorNorm] = (profCount[aula.professorNorm] || 0) + 1;
      if (aula.salaNorm) {
        salaCount[aula.salaNorm] = (salaCount[aula.salaNorm] || 0) + 1;
      }
      if (indisp[aula.professorNorm]?.[slot]) c += 1;
    });
    Object.values(profCount).forEach((n) => {
      if (n > 1) c += n - 1;
    });
    Object.values(salaCount).forEach((n) => {
      if (n > 1) c += n - 1;
    });
    return c;
  }

  function paresDoItem(itemId: number): number {
    const set = new Set<number>();
    aulas.forEach((a) => {
      if (a.item === itemId && a.slot >= 0) set.add(a.slot);
    });
    let pares = 0;
    set.forEach((s) => {
      if (
        s % nHor + 1 < nHor &&
        parseInt(modelo.horarios[s % nHor], 10) !== 5 &&
        set.has(s + 1)
      ) {
        pares++;
      }
    });
    return pares;
  }
  const deficitGem = (itemId: number) =>
    Math.max(0, (gemExigidas[itemId] || 0) - paresDoItem(itemId));
  const PESO_GEM = 2;
  function custoLocal(slots: number[], itemIds: number[]): number {
    let c = 0;
    const vistos = new Set<string>();
    slots.forEach((s) => {
      if (!vistos.has(`s${s}`)) {
        vistos.add(`s${s}`);
        c += conflitosSlot(s);
      }
    });
    itemIds.forEach((id) => {
      if (!vistos.has(`i${id}`)) {
        vistos.add(`i${id}`);
        c += PESO_GEM * deficitGem(id);
      }
    });
    return c;
  }
  function custoTotal(): number {
    let c = 0;
    for (let s = 0; s < modelo.nSlots; s++) c += conflitosSlot(s);
    modelo.itens.forEach((item) => {
      c += PESO_GEM * deficitGem(item.id);
    });
    return c;
  }
  function trocar(aula: AulaSolver, slotDestino: number): number {
    const turma = aula.turma;
    const slotOrigem = aula.slot;
    const outroId = ocupante[chaveTS(turma, slotDestino)];
    ocupante[chaveTS(turma, slotOrigem)] = outroId == null ? -1 : outroId;
    ocupante[chaveTS(turma, slotDestino)] = aula.id;
    aula.slot = slotDestino;
    if (outroId != null && outroId >= 0) aulas[outroId].slot = slotOrigem;
    return outroId;
  }
  function inicializar() {
    ocupante = {};
    modelo.turmas.forEach((turma) => {
      const vagas = embaralhar(modelo.livres[turma].slice());
      const lista = embaralhar(aulasPorTurma[turma].slice());
      vagas.forEach((slot, i) => {
        if (i < lista.length) {
          lista[i].slot = slot;
          ocupante[chaveTS(turma, slot)] = lista[i].id;
        } else {
          ocupante[chaveTS(turma, slot)] = -1;
        }
      });
    });
  }
  function aulasConflitantes(): AulaSolver[] {
    const deficitPorItem: Record<number, number> = {};
    modelo.itens.forEach((item) => {
      deficitPorItem[item.id] = deficitGem(item.id);
    });
    return aulas.filter((aula) => {
      const slot = aula.slot;
      const fixoP = modelo.profFixoOcupado[slot] || {};
      const fixoS = modelo.salaFixaOcupada[slot] || {};
      if (fixoP[aula.professorNorm]) return true;
      if (aula.salaNorm && fixoS[aula.salaNorm]) return true;
      if (indisp[aula.professorNorm]?.[slot]) return true;
      for (const turma of modelo.turmas) {
        if (turma === aula.turma) continue;
        const id = ocupante[chaveTS(turma, slot)];
        if (id == null || id < 0) continue;
        const outra = aulas[id];
        if (
          outra.professorNorm === aula.professorNorm ||
          (aula.salaNorm && outra.salaNorm === aula.salaNorm)
        ) {
          return true;
        }
      }
      return deficitPorItem[aula.item] > 0;
    });
  }
  const salvarEstado = () => aulas.map((a) => a.slot);
  function restaurarEstado(slots: number[]) {
    ocupante = {};
    modelo.turmas.forEach((turma) => {
      modelo.livres[turma].forEach((s) => {
        ocupante[chaveTS(turma, s)] = -1;
      });
    });
    aulas.forEach((aula, i) => {
      aula.slot = slots[i];
      ocupante[chaveTS(aula.turma, aula.slot)] = aula.id;
    });
  }

  let melhor: number[] | null = null;
  let melhorCusto = Infinity;
  let reinicios = 0;
  let passosTotal = 0;
  while (Date.now() - inicio < tempoLimiteMs) {
    reinicios++;
    inicializar();
    let custo = custoTotal();
    let semMelhora = 0;
    for (let passo = 0; passo < 6000 && custo > 0; passo++) {
      passosTotal++;
      const conflitantes = aulasConflitantes();
      if (!conflitantes.length) break;
      const aula = conflitantes[Math.floor(rng() * conflitantes.length)];
      const vagasTurma = modelo.livres[aula.turma];
      let melhorDelta = Infinity;
      let candidatos: number[] = [];
      vagasTurma.forEach((destino) => {
        if (destino === aula.slot) return;
        const outroId = ocupante[chaveTS(aula.turma, destino)];
        const itensAfetados = [aula.item];
        if (outroId != null && outroId >= 0) itensAfetados.push(aulas[outroId].item);
        const origem = aula.slot;
        const antes = custoLocal([origem, destino], itensAfetados);
        trocar(aula, destino);
        const depois = custoLocal([destino, origem], itensAfetados);
        trocar(aula, origem);
        const delta = depois - antes;
        if (delta < melhorDelta) {
          melhorDelta = delta;
          candidatos = [destino];
        } else if (delta === melhorDelta) {
          candidatos.push(destino);
        }
      });
      const destinoEscolhido =
        rng() < 0.04
          ? vagasTurma[Math.floor(rng() * vagasTurma.length)]
          : candidatos[Math.floor(rng() * candidatos.length)];
      if (destinoEscolhido !== aula.slot) {
        const outroId = ocupante[chaveTS(aula.turma, destinoEscolhido)];
        const itensAfetados = [aula.item];
        if (outroId != null && outroId >= 0) itensAfetados.push(aulas[outroId].item);
        const origem = aula.slot;
        const antes = custoLocal([origem, destinoEscolhido], itensAfetados);
        trocar(aula, destinoEscolhido);
        const depois = custoLocal([destinoEscolhido, origem], itensAfetados);
        custo += depois - antes;
        semMelhora = depois < antes ? 0 : semMelhora + 1;
      } else {
        semMelhora++;
      }
      if (semMelhora > 700) break;
      if (passo % 200 === 199) {
        custo = custoTotal();
        if (Date.now() - inicio > tempoLimiteMs) break;
      }
    }
    custo = custoTotal();
    if (custo < melhorCusto) {
      melhorCusto = custo;
      melhor = salvarEstado();
    }
    if (melhorCusto === 0) break;
  }
  if (melhor) restaurarEstado(melhor);
  if (!aulas.length) melhorCusto = 0;

  // Fase suave: menos janelas/repetições sem quebrar restrição dura.
  const presencaFixa: Record<string, number> = {};
  const regulares = new Set(modelo.professores.map((p) => normalizar(p)));
  Object.entries(modelo.profFixoOcupado).forEach(([slotTxt, profs]) => {
    const slot = Number(slotTxt);
    const dia = Math.floor(slot / nHor);
    const hor = slot % nHor;
    Object.keys(profs).forEach((p) => {
      if (!regulares.has(p)) return;
      const k = `${p}|${dia}`;
      presencaFixa[k] = (presencaFixa[k] || 0) | (1 << hor);
    });
  });
  function janelasDeMascara(mask: number): number {
    if (!mask) return 0;
    let primeiro = 0;
    while (!(mask & (1 << primeiro))) primeiro++;
    let ultimo = nHor - 1;
    while (!(mask & (1 << ultimo))) ultimo--;
    let g = 0;
    for (let h = primeiro; h <= ultimo; h++) if (!(mask & (1 << h))) g++;
    return g;
  }
  const evitarUltimo = opcoes.evitarUltimoHorario || {};
  function custoSuave(): {
    janelas: number;
    custo: number;
    ultimosEvitaveis: number;
  } {
    const presenca: Record<string, number> = { ...presencaFixa };
    const porItemDia: Record<string, number> = {};
    aulas.forEach((aula) => {
      const dia = Math.floor(aula.slot / nHor);
      const hor = aula.slot % nHor;
      const k = `${aula.professorNorm}|${dia}`;
      presenca[k] = (presenca[k] || 0) | (1 << hor);
      const k2 = `${aula.item}|${dia}`;
      porItemDia[k2] = (porItemDia[k2] || 0) + 1;
    });
    let janelas = 0;
    Object.values(presenca).forEach((mask) => {
      janelas += janelasDeMascara(mask);
    });
    let repeticoes = 0;
    Object.values(porItemDia).forEach((n) => {
      if (n > 1) repeticoes += n - 1;
    });
    let gemTotal = 0;
    modelo.itens.forEach((item) => {
      gemTotal += Math.min(gemExigidas[item.id] || 0, paresDoItem(item.id));
    });
    // Preferência suave: último horário de quem pediu para evitar.
    let ultimosEvitaveis = 0;
    aulas.forEach((aula) => {
      if (evitarUltimo[aula.professorNorm] && aula.slot % nHor === nHor - 1) {
        ultimosEvitaveis++;
      }
    });
    return {
      janelas,
      ultimosEvitaveis,
      custo:
        janelas * 3 +
        Math.max(0, repeticoes - gemTotal) * 3 +
        ultimosEvitaveis * 2,
    };
  }
  const tempoSuaveMs = opcoes.tempoSuaveMs == null ? 800 : opcoes.tempoSuaveMs;
  if (melhorCusto === 0 && tempoSuaveMs > 0 && aulas.length) {
    const fimSuave = Date.now() + tempoSuaveMs;
    let custoSuaveAtual = custoSuave().custo;
    let melhorSuave = custoSuaveAtual;
    let melhorEstadoSuave = salvarEstado();
    while (Date.now() < fimSuave) {
      const fracaoRestante = Math.max(0, (fimSuave - Date.now()) / tempoSuaveMs);
      const temperatura = 2.5 * fracaoRestante;
      const turma = modelo.turmas[Math.floor(rng() * modelo.turmas.length)];
      const vagas = modelo.livres[turma];
      if (vagas.length < 2) continue;
      const s1 = vagas[Math.floor(rng() * vagas.length)];
      const s2 = vagas[Math.floor(rng() * vagas.length)];
      if (s1 === s2) continue;
      const id1 = ocupante[chaveTS(turma, s1)];
      if (id1 == null || id1 < 0) continue;
      const aula1 = aulas[id1];
      const id2 = ocupante[chaveTS(turma, s2)];
      const itensAfetados = [aula1.item];
      if (id2 != null && id2 >= 0) itensAfetados.push(aulas[id2].item);
      const antesDuro = custoLocal([s1, s2], itensAfetados);
      trocar(aula1, s2);
      const depoisDuro = custoLocal([s2, s1], itensAfetados);
      if (depoisDuro > antesDuro) {
        trocar(aula1, s1);
        continue;
      }
      const novoSuave = custoSuave().custo;
      const delta = novoSuave - custoSuaveAtual;
      if (delta <= 0 || rng() < Math.exp(-delta / Math.max(temperatura, 0.01))) {
        custoSuaveAtual = novoSuave;
        if (novoSuave < melhorSuave) {
          melhorSuave = novoSuave;
          melhorEstadoSuave = salvarEstado();
        }
      } else {
        trocar(aula1, s1);
      }
    }
    restaurarEstado(melhorEstadoSuave);
  }

  const grade: Record<string, CelulaGerada> = {};
  modelo.turmas.forEach((turma) => {
    for (let s = 0; s < modelo.nSlots; s++) {
      const fixo = modelo.fixos[`${turma}|${s}`];
      grade[`${turma}|${s}`] = fixo
        ? {
            tipo: 'fixo',
            texto: buildCellText(
              fixo.professor,
              fixo.salaRef,
              fixo.tipo,
              fixo.textoOriginal
            ),
          }
        : { tipo: 'vazio', texto: '' };
    }
  });
  const registros: RegistroAula[] = Object.values(modelo.fixos).map((r) => ({
    ...r,
  }));
  aulas.forEach((aula) => {
    const item = modelo.itens[aula.item];
    const dia = modelo.dias[Math.floor(aula.slot / nHor)];
    const horario = modelo.horarios[aula.slot % nHor];
    const texto = item.sala ? `${item.rotulo} (${item.sala})` : item.rotulo;
    grade[`${aula.turma}|${aula.slot}`] = {
      tipo: 'regular',
      item: aula.item,
      texto,
    };
    registros.push({
      dia,
      horario,
      turma: aula.turma,
      professor: item.rotulo,
      salaRef: item.sala,
      tipo: 'regular',
      textoOriginal: texto,
    });
  });

  const motivoConflito = (aula: AulaSolver): string => {
    const slot = aula.slot;
    const motivos: string[] = [];
    if (indisp[aula.professorNorm]?.[slot]) {
      motivos.push('professor indisponível neste dia/horário');
    }
    if ((modelo.profFixoOcupado[slot] || {})[aula.professorNorm]) {
      motivos.push('professor já está em bloco fixo neste horário');
    }
    if (
      aula.salaNorm &&
      (modelo.salaFixaOcupada[slot] || {})[aula.salaNorm]
    ) {
      motivos.push('sala já está em bloco fixo neste horário');
    }
    for (const turma of modelo.turmas) {
      if (turma === aula.turma) continue;
      const id = ocupante[chaveTS(turma, slot)];
      if (id == null || id < 0) continue;
      const outra = aulas[id];
      if (outra.professorNorm === aula.professorNorm) {
        motivos.push(`professor também está no ${turma} neste horário`);
      }
      if (aula.salaNorm && outra.salaNorm === aula.salaNorm) {
        motivos.push(`sala também está no ${turma} neste horário`);
      }
    }
    if (deficitGem(aula.item) > 0) {
      motivos.push('faltam aulas geminadas (duas seguidas) deste item');
    }
    return motivos.join('; ') || 'conflito com outra aula';
  };

  const conflitosRestantes =
    melhorCusto > 0
      ? aulasConflitantes().map((aula) => ({
          turma: aula.turma,
          rotulo: modelo.itens[aula.item].rotulo,
          dia: modelo.dias[Math.floor(aula.slot / nHor)],
          horario: modelo.horarios[aula.slot % nHor],
          motivo: motivoConflito(aula),
        }))
      : [];

  // Nome de exibição com acento (o solver trabalha normalizado: KENIA).
  const nomeExibicao = (professorNorm: string): string =>
    modelo.itens.find(
      (item) => normalizar(item.professor) === professorNorm
    )?.professor || capitalize(professorNorm);

  // Blocos fixos citando professor indisponível: sinalizar, nunca mover.
  const conflitosFixos: ConflitoFixoGerador[] = [];
  Object.entries(modelo.fixos).forEach(([chave, fixo]) => {
    const slot = Number(chave.split('|')[1]);
    const texto = buildCellText(
      fixo.professor,
      fixo.salaRef,
      fixo.tipo,
      fixo.textoOriginal
    );
    professoresDaCelula(texto).forEach((citadoNorm) => {
      if (indisp[citadoNorm]?.[slot]) {
        conflitosFixos.push({
          professor: nomeExibicao(citadoNorm),
          dia: modelo.dias[Math.floor(slot / nHor)],
          horario: modelo.horarios[slot % nHor],
          turma: fixo.turma,
          texto,
        });
      }
    });
  });

  // Relatório claro do que impede zerar (capacidade x carga etc.).
  const motivosInviabilidade: string[] = [];
  conflitosFixos.forEach((c) => {
    motivosInviabilidade.push(
      `Bloco fixo "${c.texto}" no ${c.turma}, ${c.dia}, ${c.horario} aula cita ${c.professor} em horário marcado como indisponível. O bloco foi preservado onde está: edite o bloco na grade ou retire a marcação de indisponibilidade.`
    );
  });
  naoAlocadasPrevias.forEach((n) => motivosInviabilidade.push(n.motivo));
  if (melhorCusto > 0) {
    const cargaPorProfessor = new Map<string, number>();
    aulas.forEach((aula) => {
      cargaPorProfessor.set(
        aula.professorNorm,
        (cargaPorProfessor.get(aula.professorNorm) || 0) + 1
      );
    });
    cargaPorProfessor.forEach((carga, professorNorm) => {
      let capacidade = 0;
      for (let slot = 0; slot < modelo.nSlots; slot++) {
        if (indisp[professorNorm]?.[slot]) continue;
        if ((modelo.profFixoOcupado[slot] || {})[professorNorm]) continue;
        capacidade++;
      }
      if (carga > capacidade) {
        motivosInviabilidade.push(
          `${nomeExibicao(professorNorm)} tem ${carga} aulas regulares, mas só ${capacidade} horários disponíveis na semana (descontadas as indisponibilidades e os blocos fixos dele). É impossível zerar sem liberar horários ou reduzir a carga.`
        );
      }
    });
    modelo.itens.forEach((item) => {
      const professorNorm = normalizar(item.professor);
      const vagasDisponiveis = modelo.livres[item.turma].filter(
        (slot) =>
          !indisp[professorNorm]?.[slot] &&
          !(modelo.profFixoOcupado[slot] || {})[professorNorm]
      ).length;
      const quantidade = aulas.filter((a) => a.item === item.id).length;
      if (quantidade > vagasDisponiveis) {
        motivosInviabilidade.push(
          `${item.rotulo} no ${item.turma}: ${quantidade} aulas, mas só ${vagasDisponiveis} horários livres da turma fora das indisponibilidades/blocos fixos do professor.`
        );
      }
    });
    motivosInviabilidade.push(
      `O gerador não zerou os conflitos em ${reinicios} tentativa(s) (semente ${seed}). Veja os conflitos restantes abaixo; tente outra semente ou relaxe alguma indisponibilidade/aulas geminadas.`
    );
  }

  return {
    seed,
    grade,
    registros,
    totalAulas: aulas.length + naoAlocadasPrevias.length,
    alocadas: aulas.length,
    naoAlocadas: naoAlocadasPrevias,
    conflitosRestantes,
    conflitosFixos,
    motivosInviabilidade,
    ultimosHorariosEvitaveis: custoSuave().ultimosEvitaveis,
    custoDuro: melhorCusto,
    reinicios,
    passos: passosTotal,
    tempoMs: Date.now() - inicio,
    janelas: custoSuave().janelas,
    geminadasExigidas: gemExigidas,
  };
}

/** Validação independente da prévia gerada. Retorna lista de erros. */
export function validarGeracao(
  modelo: ModeloGerador,
  resultado: ResultadoGerador,
  opcoes: OpcoesGerador = {}
): string[] {
  const erros: string[] = [];
  const indisp = opcoes.indisponibilidades || {};
  const porSlot: Record<number, { turma: string; cel: CelulaGerada }[]> = {};
  modelo.turmas.forEach((turma) => {
    for (let s = 0; s < modelo.nSlots; s++) {
      const cel = resultado.grade[`${turma}|${s}`];
      const dia = modelo.dias[Math.floor(s / modelo.nHor)];
      const horario = modelo.horarios[s % modelo.nHor];
      const fixoOriginal = modelo.fixos[`${turma}|${s}`];
      if (fixoOriginal && (!cel || cel.tipo !== 'fixo')) {
        erros.push(`Bloco fixo alterado: ${turma} ${dia} ${horario}`);
      }
      if (!cel || cel.tipo === 'vazio') continue;
      porSlot[s] = porSlot[s] || [];
      porSlot[s].push({ turma, cel });
    }
  });
  Object.entries(porSlot).forEach(([slotTxt, celulas]) => {
    const slot = Number(slotTxt);
    const dia = modelo.dias[Math.floor(slot / modelo.nHor)];
    const horario = modelo.horarios[slot % modelo.nHor];
    const profs: Record<string, string> = {};
    const salas: Record<string, string> = {};
    celulas.forEach(({ turma, cel }) => {
      professoresDaCelula(cel.texto).forEach((p) => {
        if (profs[p] && profs[p] !== turma) {
          erros.push(
            `Professor ${p} em duas turmas: ${dia} ${horario} (${profs[p]} e ${turma})`
          );
        }
        profs[p] = turma;
      });
      const m = cel.texto.match(/\(([^)]+)\)\s*$/);
      if (m) {
        const salaNorm = normalizar(m[1]);
        if (salas[salaNorm] && salas[salaNorm] !== turma) {
          erros.push(
            `Sala ${m[1]} em duas turmas: ${dia} ${horario} (${salas[salaNorm]} e ${turma})`
          );
        }
        salas[salaNorm] = turma;
      }
      if (cel.tipo === 'regular' && cel.item != null) {
        const item = modelo.itens[cel.item];
        if (indisp[normalizar(item.professor)]?.[slot]) {
          erros.push(
            `Indisponibilidade violada: ${item.professor} ${dia} ${horario}`
          );
        }
      }
      if (cel.tipo === 'fixo') {
        professoresDaCelula(cel.texto).forEach((citadoNorm) => {
          if (indisp[citadoNorm]?.[slot]) {
            erros.push(
              `Bloco fixo em horário indisponível: ${cel.texto} (${turma}, ${dia}, ${horario} aula)`
            );
          }
        });
      }
    });
  });
  const contagem: Record<number, number> = {};
  Object.values(resultado.grade).forEach((cel) => {
    if (cel.tipo === 'regular' && cel.item != null) {
      contagem[cel.item] = (contagem[cel.item] || 0) + 1;
    }
  });
  modelo.itens.forEach((item) => {
    const esperado =
      opcoes.quantidades && opcoes.quantidades[item.id] != null
        ? opcoes.quantidades[item.id]
        : item.quantidade;
    const obtido = contagem[item.id] || 0;
    const faltam = resultado.naoAlocadas.filter((n) => n.item === item.id).length;
    if (obtido + faltam !== esperado) {
      erros.push(
        `Carga divergente ${item.turma} ${item.rotulo}: esperado ${esperado}, alocado ${obtido}, fora ${faltam}`
      );
    }
    const exigidas = resultado.geminadasExigidas[item.id] || 0;
    if (exigidas) {
      const slots = new Set<number>();
      modelo.turmas.forEach((turma) => {
        for (let s = 0; s < modelo.nSlots; s++) {
          const cel = resultado.grade[`${turma}|${s}`];
          if (cel?.tipo === 'regular' && cel.item === item.id) slots.add(s);
        }
      });
      let pares = 0;
      slots.forEach((s) => {
        if (
          s % modelo.nHor + 1 < modelo.nHor &&
          parseInt(modelo.horarios[s % modelo.nHor], 10) !== 5 &&
          slots.has(s + 1)
        ) {
          pares++;
        }
      });
      if (pares < exigidas) {
        erros.push(
          `Geminadas insuficientes ${item.turma} ${item.rotulo}: ${pares} de ${exigidas}`
        );
      }
    }
  });
  return erros;
}
