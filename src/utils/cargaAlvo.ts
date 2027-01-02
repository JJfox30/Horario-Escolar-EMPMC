import {
  CargaAlvoEntry,
  EscolaConfig,
  IndisponibilidadeProfessor,
  MateriaEntry,
  RegistroAula,
} from '../types/schedule';
import { nomeProfessorNorm } from './faltaSubstituicao';
import {
  construirModeloGerador,
  gerarHorario,
  ItemGerador,
  ModeloGerador,
  OpcoesGerador,
  ResultadoGerador,
} from './geradorHorario';
import { mapaIndisponibilidadesSolver } from './indisponibilidade';
import { cleanSigla, siglaDoProfessor } from './materiasCadastro';
import { normalizar } from './scheduleParser';

/*
 * Carga-alvo configurável do Gerador (por escola).
 *
 * Cadastro de aulas/semana por matéria × turma, com o professor
 * responsável escolhido entre os cadastrados (a sigla do rótulo, ex.:
 * "CIE KÊNIA", diz a matéria dele; quando só há um professor da matéria,
 * ele é derivado como sugestão). Sala temática e pares geminados são
 * opcionais por linha e o solver os respeita como já faz na fonte
 * "grade atual".
 *
 * A validação de consistência roda antes de gerar e só avisa — nunca
 * trava a consulta do cadastro: soma da turma × horários livres
 * (descontados os blocos fixos), carga do professor × horários
 * disponíveis (descontadas indisponibilidades e blocos fixos dele),
 * matéria sem professor, turma fora da configuração etc.
 */

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function cleanText(value: unknown): string {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
}

function cleanInt(value: unknown, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(max, Math.floor(n)));
}

export function cargaAlvoId(entry: {
  turma: string;
  sigla: string;
  professor: string;
}): string {
  const base = `${entry.turma}-${entry.sigla}-${nomeProfessorNorm(entry.professor) || 'sem-professor'}`;
  return `carga-${normalizar(base).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
}

/** Identidade da linha: turma + matéria + professor (sem a sigla dele). */
export function chaveCargaAlvo(entry: CargaAlvoEntry): string {
  return [
    normalizar(entry.turma),
    normalizar(entry.sigla),
    nomeProfessorNorm(entry.professor),
  ].join('|');
}

/**
 * Limpa a lista vinda de armazenamento/backup/UI: canonicaliza a turma
 * pela configuração (quando ela existe lá; turma removida da config é
 * mantida e sinalizada na validação, não some em silêncio), funde
 * linhas repetidas somando as aulas e limita os números a faixas sãs.
 */
export function sanitizeCargaAlvo(
  value: unknown,
  config?: EscolaConfig
): CargaAlvoEntry[] {
  if (!Array.isArray(value)) return [];
  const turmaCanonica = new Map<string, string>();
  config?.turmas.forEach((t) => turmaCanonica.set(normalizar(t.nome), t.nome));

  const porChave = new Map<string, CargaAlvoEntry>();
  value.forEach((item) => {
    const raw = asRecord(item);
    const turmaRaw = cleanText(raw.turma);
    const sigla = cleanSigla(cleanText(raw.sigla));
    if (!turmaRaw || !sigla) return;
    const turma = turmaCanonica.get(normalizar(turmaRaw)) || turmaRaw;
    const professor = cleanText(raw.professor);
    const entry: CargaAlvoEntry = {
      id: cleanText(raw.id) || cargaAlvoId({ turma, sigla, professor }),
      turma,
      sigla,
      professor,
      aulasSemana: cleanInt(raw.aulasSemana, 70),
      geminadas: cleanInt(raw.geminadas, 35),
      sala: cleanText(raw.sala),
    };
    const chave = chaveCargaAlvo(entry);
    const existente = porChave.get(chave);
    if (existente) {
      existente.aulasSemana = Math.min(
        70,
        existente.aulasSemana + entry.aulasSemana
      );
      existente.geminadas = Math.min(
        35,
        existente.geminadas + entry.geminadas
      );
      if (!existente.sala) existente.sala = entry.sala;
    } else {
      porChave.set(chave, entry);
    }
  });
  return Array.from(porChave.values());
}

/** Professores cadastrados cuja sigla é a da matéria (ex.: CIE → KÊNIA). */
export function professoresDaMateria(
  sigla: string,
  professores: string[]
): string[] {
  const alvo = normalizar(cleanSigla(sigla));
  if (!alvo) return [];
  return professores.filter(
    (prof) => normalizar(siglaDoProfessor(prof)) === alvo
  );
}

/**
 * Professor derivado da matéria: só quando há exatamente um cadastrado
 * com aquela sigla. Com zero ou vários, quem escolhe é o usuário.
 */
export function professorDerivadoDaMateria(
  sigla: string,
  professores: string[]
): string {
  const daMateria = professoresDaMateria(sigla, professores);
  return daMateria.length === 1 ? daMateria[0] : '';
}

/**
 * Nome de exibição do professor sem a sigla do rótulo ("CIE KÊNIA" →
 * "KÊNIA"). Só retira o primeiro token quando ele é sigla conhecida
 * (matéria cadastrada ou a própria matéria da linha), para não cortar
 * nome composto cadastrado sem sigla.
 */
export function nomeExibicaoProfessor(
  professor: string,
  siglasConhecidas: string[] = []
): string {
  const clean = cleanText(professor);
  const partes = clean.split(' ').filter(Boolean);
  if (partes.length < 2) return clean;
  const siglas = new Set(siglasConhecidas.map((s) => normalizar(s)));
  return siglas.has(normalizar(partes[0]))
    ? partes.slice(1).join(' ')
    : clean;
}

/**
 * Rótulo da aula gerada a partir da linha: a matéria é a da carga-alvo
 * e o nome é o do professor escolhido ("MAT" + "CIE KÊNIA" → "MAT
 * KÊNIA" quando ela cobre outra matéria; a divergência é avisada na
 * validação, não escondida).
 */
export function rotuloCargaAlvo(
  entry: CargaAlvoEntry,
  materias: MateriaEntry[] = []
): string {
  const nome = nomeExibicaoProfessor(entry.professor, [
    entry.sigla,
    ...materias.map((m) => m.sigla),
  ]);
  return nome ? `${cleanSigla(entry.sigla)} ${nome}` : cleanSigla(entry.sigla);
}

/**
 * Ponto de partida: a carga atual da grade vira carga-alvo (turma,
 * matéria, professor, aulas/semana, geminadas detectadas e sala modal
 * de cada item regular; blocos fixos não entram, como no Gerador).
 */
export function importarCargaAtual(
  config: EscolaConfig,
  registros: RegistroAula[]
): CargaAlvoEntry[] {
  const modelo = construirModeloGerador(config, registros);
  const ordemTurma = new Map(modelo.turmas.map((t, i) => [t, i]));
  const entries = modelo.itens.map((item) => ({
    id: cargaAlvoId({
      turma: item.turma,
      sigla: item.disciplina,
      professor: item.rotulo,
    }),
    turma: item.turma,
    sigla: cleanSigla(item.disciplina),
    professor: item.rotulo,
    aulasSemana: item.quantidade,
    geminadas: item.geminadasDetectadas,
    sala: item.sala,
  }));
  return sanitizeCargaAlvo(entries, config).sort(
    (a, b) =>
      (ordemTurma.get(a.turma) ?? 999) - (ordemTurma.get(b.turma) ?? 999) ||
      a.sigla.localeCompare(b.sigla, 'pt-BR') ||
      a.professor.localeCompare(b.professor, 'pt-BR')
  );
}

export interface ResumoCargaAlvo {
  linhas: number;
  totalAulas: number;
  turmas: number;
  semProfessor: number;
}

export function resumoCargaAlvo(cargaAlvo: CargaAlvoEntry[]): ResumoCargaAlvo {
  const ativas = cargaAlvo.filter((e) => e.aulasSemana > 0);
  return {
    linhas: cargaAlvo.length,
    totalAulas: ativas.reduce((s, e) => s + e.aulasSemana, 0),
    turmas: new Set(ativas.map((e) => normalizar(e.turma))).size,
    semProfessor: ativas.filter((e) => !e.professor.trim()).length,
  };
}

/** Atualiza uma linha (por id) e devolve a lista limpa, sem mutar a dada. */
export function atualizarEntradaCargaAlvo(
  cargaAlvo: CargaAlvoEntry[],
  id: string,
  patch: Partial<CargaAlvoEntry>,
  config?: EscolaConfig
): CargaAlvoEntry[] {
  const lista = sanitizeCargaAlvo(
    cargaAlvo.map((entry) =>
      entry.id === id ? { ...entry, ...patch, id: entry.id } : entry
    ),
    config
  );
  // A sala é texto livre digitado: preservar o que foi digitado (inclusive
  // o espaço no fim) para não colar as palavras durante a digitação. A
  // limpeza acontece ao recarregar/importar.
  if (typeof patch.sala === 'string') {
    return lista.map((entry) =>
      entry.id === id ? { ...entry, sala: patch.sala as string } : entry
    );
  }
  return lista;
}

export function removerEntradaCargaAlvo(
  cargaAlvo: CargaAlvoEntry[],
  id: string
): CargaAlvoEntry[] {
  return cargaAlvo.filter((entry) => entry.id !== id);
}

/** Ao renomear um professor, a carga-alvo dele acompanha o novo rótulo. */
export function renomearProfessorCargaAlvo(
  cargaAlvo: CargaAlvoEntry[],
  nomeAntigo: string,
  nomeNovo: string
): CargaAlvoEntry[] {
  const identidadeAntiga = nomeProfessorNorm(nomeAntigo);
  const rotuloNovo = cleanText(nomeNovo);
  if (!identidadeAntiga || !rotuloNovo) return cargaAlvo;
  return sanitizeCargaAlvo(
    cargaAlvo.map((entry) =>
      nomeProfessorNorm(entry.professor) === identidadeAntiga
        ? { ...entry, professor: rotuloNovo }
        : entry
    )
  );
}

/** Ao trocar a sigla de uma matéria, as linhas dela acompanham. */
export function renomearMateriaCargaAlvo(
  cargaAlvo: CargaAlvoEntry[],
  siglaAntiga: string,
  siglaNova: string
): CargaAlvoEntry[] {
  const antiga = normalizar(cleanSigla(siglaAntiga));
  const nova = cleanSigla(siglaNova);
  if (!antiga || !nova) return cargaAlvo;
  return sanitizeCargaAlvo(
    cargaAlvo.map((entry) => {
      const sigla = normalizar(entry.sigla) === antiga ? nova : entry.sigla;
      const partes = entry.professor.split(/\s+/).filter(Boolean);
      const professor =
        partes.length > 1 && normalizar(partes[0]) === antiga
          ? [nova, ...partes.slice(1)].join(' ')
          : entry.professor;
      return { ...entry, sigla, professor };
    })
  );
}

export interface ProblemaCargaAlvo {
  tipo:
    | 'vazia'
    | 'turma-fora-config'
    | 'materia-nao-cadastrada'
    | 'sem-professor'
    | 'professor-outra-materia'
    | 'turma-excede'
    | 'turma-com-vagas'
    | 'professor-excede'
    | 'item-excede'
    | 'sala-excede'
    | 'geminadas-excede';
  severidade: 'erro' | 'aviso';
  mensagem: string;
}

export interface ValidacaoCargaAlvoInput {
  config: EscolaConfig;
  registros: RegistroAula[];
  cargaAlvo: CargaAlvoEntry[];
  materias?: MateriaEntry[];
  indisponibilidades?: IndisponibilidadeProfessor[];
}

/**
 * Consistência da carga-alvo com a escola: avisos claros antes de
 * gerar, sem travar a consulta. "Erro" = a prévia não fecha como está
 * (aula sem professor, soma maior que os horários livres...); "aviso"
 * = fecha, mas vale conferir (vagas sobrando, professor de outra
 * matéria cobrindo, geminadas acima do possível...).
 */
export function validarCargaAlvo(
  input: ValidacaoCargaAlvoInput
): ProblemaCargaAlvo[] {
  const { config, registros } = input;
  const cargaAlvo = sanitizeCargaAlvo(input.cargaAlvo, config);
  const materias = input.materias || [];
  const problemas: ProblemaCargaAlvo[] = [];
  const ativas = cargaAlvo.filter((e) => e.aulasSemana > 0);

  if (!ativas.length) {
    problemas.push({
      tipo: 'vazia',
      severidade: 'aviso',
      mensagem:
        'Nenhuma carga-alvo cadastrada nesta escola. Importe a carga atual como ponto de partida ou adicione linhas de matéria × turma.',
    });
    return problemas;
  }

  const modelo = construirModeloGerador(config, registros);
  const indisp = mapaIndisponibilidadesSolver(
    config,
    input.indisponibilidades || []
  );
  const siglasCadastradas = new Set(materias.map((m) => normalizar(m.sigla)));
  const nomeMateria = (sigla: string) =>
    materias.find((m) => normalizar(m.sigla) === normalizar(sigla))?.nome ||
    cleanSigla(sigla);
  const turmasConfig = new Map(
    config.turmas.map((t) => [normalizar(t.nome), t.nome])
  );

  ativas.forEach((entry) => {
    const rotuloMateria = `${nomeMateria(entry.sigla)} (${cleanSigla(entry.sigla)})`;
    if (!turmasConfig.has(normalizar(entry.turma))) {
      problemas.push({
        tipo: 'turma-fora-config',
        severidade: 'erro',
        mensagem: `${rotuloMateria} no ${entry.turma}: a turma não está na configuração desta escola, então essas ${entry.aulasSemana} aula(s) ficam de fora da geração.`,
      });
    }
    if (materias.length && !siglasCadastradas.has(normalizar(entry.sigla))) {
      problemas.push({
        tipo: 'materia-nao-cadastrada',
        severidade: 'aviso',
        mensagem: `${rotuloMateria} no ${entry.turma}: a sigla ${cleanSigla(entry.sigla)} não está no cadastro de matérias desta escola.`,
      });
    }
    if (!entry.professor.trim()) {
      problemas.push({
        tipo: 'sem-professor',
        severidade: 'erro',
        mensagem: `${rotuloMateria} no ${entry.turma}: ${entry.aulasSemana} aula(s)/semana sem professor responsável. Escolha o professor da linha para gerar.`,
      });
    } else {
      const siglaProfessor = siglaDoProfessor(entry.professor);
      if (
        siglaProfessor &&
        normalizar(siglaProfessor) !== normalizar(entry.sigla) &&
        siglasCadastradas.has(normalizar(siglaProfessor))
      ) {
        problemas.push({
          tipo: 'professor-outra-materia',
          severidade: 'aviso',
          mensagem: `${rotuloMateria} no ${entry.turma}: o professor escolhido é ${entry.professor} (matéria ${siglaProfessor}). A aula gerada sai como "${rotuloCargaAlvo(entry, materias)}".`,
        });
      }
    }
    const maxGeminadas = Math.floor(entry.aulasSemana / 2);
    if (entry.geminadas > maxGeminadas) {
      problemas.push({
        tipo: 'geminadas-excede',
        severidade: 'aviso',
        mensagem: `${rotuloCargaAlvo(entry, materias)} no ${entry.turma}: ${entry.geminadas} par(es) geminado(s) para ${entry.aulasSemana} aula(s) — o máximo possível é ${maxGeminadas}, e o gerador usa esse teto.`,
      });
    }
  });

  // Soma por turma × horários livres (total da semana − blocos fixos).
  config.turmas.forEach((turma) => {
    const soma = ativas
      .filter((e) => normalizar(e.turma) === normalizar(turma.nome))
      .reduce((s, e) => s + e.aulasSemana, 0);
    const livres = modelo.livres[turma.nome]?.length ?? modelo.nSlots;
    const fixos = modelo.nSlots - livres;
    if (soma > livres) {
      problemas.push({
        tipo: 'turma-excede',
        severidade: 'erro',
        mensagem: `Turma ${turma.nome}: a carga-alvo soma ${soma} aulas/semana, mas só há ${livres} horários livres (${modelo.nSlots} na semana − ${fixos} de blocos fixos). Sobram ${soma - livres} aula(s) sem lugar.`,
      });
    } else if (soma < livres) {
      problemas.push({
        tipo: 'turma-com-vagas',
        severidade: 'aviso',
        mensagem: `Turma ${turma.nome}: a carga-alvo soma ${soma} aulas/semana para ${livres} horários livres — ${livres - soma} horário(s) ficam vazios na prévia.`,
      });
    }
  });

  // Carga do professor × horários disponíveis dele na semana.
  const porProfessor = new Map<
    string,
    { exibicao: string; carga: number }
  >();
  ativas.forEach((entry) => {
    const identidade = nomeProfessorNorm(entry.professor);
    if (!identidade) return;
    const atual = porProfessor.get(identidade) || {
      exibicao: nomeExibicaoProfessor(entry.professor, [
        entry.sigla,
        ...materias.map((m) => m.sigla),
      ]),
      carga: 0,
    };
    atual.carga += entry.aulasSemana;
    porProfessor.set(identidade, atual);
  });
  porProfessor.forEach((info, identidade) => {
    let disponiveis = 0;
    for (let slot = 0; slot < modelo.nSlots; slot++) {
      if (indisp[identidade]?.[slot]) continue;
      if ((modelo.profFixoOcupado[slot] || {})[identidade]) continue;
      disponiveis++;
    }
    if (info.carga > disponiveis) {
      problemas.push({
        tipo: 'professor-excede',
        severidade: 'erro',
        mensagem: `${info.exibicao} tem ${info.carga} aulas/semana na carga-alvo, mas só ${disponiveis} horários disponíveis na semana (descontadas as indisponibilidades e os blocos fixos dele). É impossível zerar sem liberar horários ou reduzir a carga.`,
      });
    }
  });

  // Linha isolada × horários livres da turma fora das restrições do professor.
  ativas.forEach((entry) => {
    const turma = turmasConfig.get(normalizar(entry.turma));
    const identidade = nomeProfessorNorm(entry.professor);
    if (!turma || !identidade) return;
    const vagas = (modelo.livres[turma] || []).filter(
      (slot) =>
        !indisp[identidade]?.[slot] &&
        !(modelo.profFixoOcupado[slot] || {})[identidade]
    ).length;
    if (entry.aulasSemana > vagas) {
      problemas.push({
        tipo: 'item-excede',
        severidade: 'erro',
        mensagem: `${rotuloCargaAlvo(entry, materias)} no ${turma}: ${entry.aulasSemana} aulas/semana, mas só ${vagas} horários livres da turma fora das indisponibilidades/blocos fixos do professor.`,
      });
    }
  });

  // Sala temática × horários em que ela não está num bloco fixo.
  const porSala = new Map<string, { sala: string; carga: number }>();
  ativas.forEach((entry) => {
    if (!entry.sala.trim()) return;
    const chave = normalizar(entry.sala);
    const atual = porSala.get(chave) || { sala: entry.sala, carga: 0 };
    atual.carga += entry.aulasSemana;
    porSala.set(chave, atual);
  });
  porSala.forEach((info, salaNorm) => {
    let disponiveis = 0;
    for (let slot = 0; slot < modelo.nSlots; slot++) {
      if ((modelo.salaFixaOcupada[slot] || {})[salaNorm]) continue;
      disponiveis++;
    }
    if (info.carga > disponiveis) {
      problemas.push({
        tipo: 'sala-excede',
        severidade: 'erro',
        mensagem: `A sala ${info.sala} soma ${info.carga} aulas/semana na carga-alvo, mas só há ${disponiveis} horários na semana fora dos blocos fixos dela.`,
      });
    }
  });

  const ordem = (p: ProblemaCargaAlvo) => (p.severidade === 'erro' ? 0 : 1);
  return problemas.sort((a, b) => ordem(a) - ordem(b));
}

export interface LinhaExcluidaCargaAlvo {
  entry: CargaAlvoEntry;
  motivo: string;
}

export interface ModeloCargaAlvo {
  modelo: ModeloGerador;
  /** Linhas que não viram item do solver (sem professor/turma inválida). */
  excluidas: LinhaExcluidaCargaAlvo[];
}

/**
 * Modelo do solver a partir da carga-alvo: blocos fixos, horários
 * livres e ocupações fixas vêm da grade atual (como na fonte padrão);
 * os itens regulares vêm do cadastro. Linha sem professor ou de turma
 * fora da configuração não é descartada em silêncio: volta em
 * `excluidas` para ser relatada na prévia.
 */
export function construirModeloCargaAlvo(
  config: EscolaConfig,
  registros: RegistroAula[],
  cargaAlvo: CargaAlvoEntry[],
  materias: MateriaEntry[] = []
): ModeloCargaAlvo {
  const base = construirModeloGerador(config, registros);
  const turmasConfig = new Map(
    config.turmas.map((t) => [normalizar(t.nome), t.nome])
  );
  const itens: ItemGerador[] = [];
  const excluidas: LinhaExcluidaCargaAlvo[] = [];

  sanitizeCargaAlvo(cargaAlvo, config)
    .filter((entry) => entry.aulasSemana > 0)
    .forEach((entry) => {
      const turma = turmasConfig.get(normalizar(entry.turma));
      if (!turma) {
        excluidas.push({
          entry,
          motivo: `Turma ${entry.turma} não está na configuração desta escola.`,
        });
        return;
      }
      if (!entry.professor.trim()) {
        excluidas.push({
          entry,
          motivo: `${cleanSigla(entry.sigla)} no ${turma} está sem professor responsável na carga-alvo.`,
        });
        return;
      }
      const rotulo = rotuloCargaAlvo(entry, materias);
      itens.push({
        id: itens.length,
        turma,
        disciplina: cleanSigla(entry.sigla),
        professor: nomeExibicaoProfessor(entry.professor, [
          entry.sigla,
          ...materias.map((m) => m.sigla),
        ]),
        rotulo,
        sala: entry.sala.trim(),
        quantidade: entry.aulasSemana,
        geminadasDetectadas: Math.min(
          entry.geminadas,
          Math.floor(entry.aulasSemana / 2)
        ),
        slotsAtuais: [],
      });
    });

  const professores = [...new Set(itens.map((it) => it.professor))].sort(
    (a, b) => a.localeCompare(b, 'pt-BR')
  );
  return {
    modelo: { ...base, itens, professores },
    excluidas,
  };
}

/**
 * Gera a prévia a partir da carga-alvo respeitando indisponibilidade,
 * blocos fixos, salas e geminadas (mesmo solver da fonte grade atual).
 * As aulas das linhas excluídas entram no total como não alocadas, com
 * o motivo — a prévia não pode ser aplicada enquanto houver alguma.
 */
export function gerarAPartirCargaAlvo(
  config: EscolaConfig,
  registros: RegistroAula[],
  cargaAlvo: CargaAlvoEntry[],
  materias: MateriaEntry[] = [],
  opcoes: OpcoesGerador = {}
): { modelo: ModeloGerador; resultado: ResultadoGerador } {
  const { modelo, excluidas } = construirModeloCargaAlvo(
    config,
    registros,
    cargaAlvo,
    materias
  );
  const resultado = gerarHorario(modelo, opcoes);
  excluidas.forEach(({ entry, motivo }) => {
    for (let i = 0; i < entry.aulasSemana; i++) {
      resultado.naoAlocadas.push({
        item: -1,
        turma: entry.turma,
        rotulo: rotuloCargaAlvo(entry, materias),
        motivo,
      });
    }
    resultado.totalAulas += entry.aulasSemana;
    resultado.motivosInviabilidade.push(
      `${rotuloCargaAlvo(entry, materias)} no ${entry.turma}: ${entry.aulasSemana} aula(s) fora da prévia — ${motivo}`
    );
  });
  return { modelo, resultado };
}
