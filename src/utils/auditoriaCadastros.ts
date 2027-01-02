import {
  CargaAlvoEntry,
  EmailEntry,
  EscolaConfig,
  MateriaEntry,
  RegistroAula,
} from '../types/schedule';
import { sanitizeCargaAlvo } from './cargaAlvo';
import { materiaDoRotulo, nomeProfessorNorm } from './faltaSubstituicao';
import { ehRegistroFixo, professoresDaCelula } from './geradorHorario';
import {
  cleanSigla,
  MATERIAS_CONHECIDAS,
} from './materiasCadastro';
import {
  buildCellText,
  capitalize,
  getActiveEscolaConfig,
  getLabelDia,
  normalizar,
  ordemDiaIndex,
} from './scheduleParser';

/*
 * Auditoria de cadastros da escola ativa (somente leitura).
 *
 * Cruza a grade com os cadastros da escola — professores (aba
 * Professores, onde fica o e-mail), matérias (aba Matérias) e, quando
 * existe, a carga-alvo do Gerador — e aponta divergências agrupadas
 * por tipo. Nada é corrigido aqui: cada item só descreve o problema e
 * traz ações de navegação para o lugar onde a correção é feita (aba,
 * cadastro pré-preenchido ou célula da grade).
 *
 * Semântica igual à do restante do sistema:
 * - Aula regular é a que não é bloco fixo/coletivo (vivência, conexão,
 *   GC/MU/IC, pré-médio, clubes...), como no Gerador.
 * - Identidade do professor é o nome sem a sigla: "CIE KÊNIA" na grade
 *   casa com "KÊNIA" ou "CIE KÊNIA" no cadastro.
 * - Sigla conhecida (MAT, PORT, CIE...) fora do cadastro de matérias é
 *   "matéria sem cadastro"; sigla fora do cadastro e desconhecida é
 *   "sigla desconhecida" (provável erro de digitação ou matéria nova).
 * - Sala só é conferida se a escola tiver cadastro de salas. Hoje a
 *   sala é texto livre na célula, sem cadastro — nesse caso a
 *   auditoria não inventa uma lista: marca salasVerificadas=false.
 */

export type TipoProblemaAuditoria =
  | 'professor-nao-cadastrado'
  | 'materia-sem-cadastro'
  | 'materia-sem-professor'
  | 'professor-sem-aula'
  | 'turma-sem-materia-esperada'
  | 'carga-divergente'
  | 'sigla-desconhecida'
  | 'sala-nao-cadastrada';

export type AbaAuditoria = 'grade' | 'professores' | 'materias' | 'gerador';

/**
 * Destino de correção de um item. O App interpreta os campos:
 * - grade + registro: abre a célula (com a grade filtrada nela);
 * - grade + professores/turma: filtra a grade;
 * - professores + cadastrarProfessor/sigla: abre "Adicionar professor"
 *   pré-preenchido (sem salvar nada);
 * - professores + buscaProfessor: busca no cadastro;
 * - materias + cadastrarMateriaSigla: abre "Adicionar matéria"
 *   pré-preenchido; materias + buscaMateria: busca no cadastro;
 * - gerador: leva à carga-alvo.
 */
export interface AcaoAuditoria {
  rotulo: string;
  aba: AbaAuditoria;
  registro?: RegistroAula;
  professores?: string[];
  turma?: string;
  sigla?: string;
  cadastrarProfessor?: string;
  buscaProfessor?: string;
  cadastrarMateriaSigla?: string;
  cadastrarMateriaNome?: string;
  buscaMateria?: string;
}

export interface ItemAuditoria {
  id: string;
  tipo: TipoProblemaAuditoria;
  severidade: 'erro' | 'aviso';
  titulo: string;
  detalhe: string;
  acoes: AcaoAuditoria[];
  /** Células de exemplo (clicáveis no painel), no máximo 3. */
  exemplos: RegistroAula[];
  /** Total de células envolvidas (exemplos é só uma amostra). */
  totalExemplos: number;
}

export interface GrupoAuditoria {
  tipo: TipoProblemaAuditoria;
  titulo: string;
  descricao: string;
  itens: ItemAuditoria[];
}

export interface ResumoAuditoria {
  aulasRegulares: number;
  professoresNaGrade: number;
  professoresCadastrados: number;
  materiasCadastradas: number;
  siglasNaGrade: number;
  linhasCargaAlvo: number;
  /** false = carga-alvo vazia; turma × matéria esperada não conferida. */
  cargaAlvoVerificada: boolean;
  /** false = escola sem cadastro de salas; salas não conferidas. */
  salasVerificadas: boolean;
  salasNaGrade: number;
}

export interface ResultadoAuditoria {
  grupos: GrupoAuditoria[];
  total: number;
  limpo: boolean;
  resumo: ResumoAuditoria;
}

export interface EntradaAuditoria {
  config?: EscolaConfig;
  registros: RegistroAula[];
  /** Cadastro de professores da escola (aba Professores). */
  emailEntries: EmailEntry[];
  materias: MateriaEntry[];
  cargaAlvo?: CargaAlvoEntry[];
  /**
   * Cadastro de salas, se um dia existir. Sem ele (undefined/vazio),
   * nenhuma sala é apontada.
   */
  salasCadastradas?: string[];
}

const GRUPOS: { tipo: TipoProblemaAuditoria; titulo: string; descricao: string }[] = [
  {
    tipo: 'professor-nao-cadastrado',
    titulo: 'Professor na grade sem cadastro',
    descricao:
      'Tem aula na grade, mas não está no cadastro de professores desta escola (aba Professores, onde fica o e-mail).',
  },
  {
    tipo: 'materia-sem-cadastro',
    titulo: 'Matéria da grade sem cadastro',
    descricao:
      'Sigla conhecida usada na grade, mas fora do cadastro de matérias desta escola (aba Matérias).',
  },
  {
    tipo: 'materia-sem-professor',
    titulo: 'Matéria cadastrada sem professor',
    descricao:
      'Matéria do cadastro sem nenhum professor cadastrado com a sigla dela.',
  },
  {
    tipo: 'professor-sem-aula',
    titulo: 'Professor cadastrado sem aula',
    descricao:
      'Está no cadastro de professores, mas não tem aula regular na grade desta escola.',
  },
  {
    tipo: 'turma-sem-materia-esperada',
    titulo: 'Turma sem matéria esperada (carga-alvo)',
    descricao:
      'A carga-alvo pede aulas da matéria na turma, mas a grade não tem nenhuma.',
  },
  {
    tipo: 'carga-divergente',
    titulo: 'Carga-alvo × grade divergente',
    descricao:
      'A quantidade de aulas da matéria na turma difere da carga-alvo cadastrada no Gerador.',
  },
  {
    tipo: 'sigla-desconhecida',
    titulo: 'Sigla desconhecida',
    descricao:
      'Sigla fora do cadastro de matérias e diferente das siglas conhecidas — pode ser erro de digitação ou matéria nova.',
  },
  {
    tipo: 'sala-nao-cadastrada',
    titulo: 'Sala fora do cadastro de salas',
    descricao: 'Sala usada na grade que não está no cadastro de salas.',
  },
];

function plural(n: number, singular: string, pluralForm: string): string {
  return `${n} ${n === 1 ? singular : pluralForm}`;
}

function listar(nomes: string[], max = 4): string {
  const unicos = [...new Set(nomes.filter(Boolean))];
  if (unicos.length <= max) return unicos.join(', ');
  return `${unicos.slice(0, max).join(', ')} e mais ${unicos.length - max}`;
}

export function auditarCadastros(entrada: EntradaAuditoria): ResultadoAuditoria {
  const { registros, emailEntries, materias } = entrada;
  const config = entrada.config || getActiveEscolaConfig();
  const cargaAlvo = sanitizeCargaAlvo(entrada.cargaAlvo || [], config).filter(
    (e) => e.aulasSemana > 0
  );
  const salasCadastradas = (entrada.salasCadastradas || [])
    .map((s) => s.trim())
    .filter(Boolean);

  const ordemHorario = new Map<string, number>();
  (config?.horarios || []).forEach((h, i) =>
    ordemHorario.set(normalizar(h.rotulo), i)
  );
  const ordenarCelulas = (lista: RegistroAula[]): RegistroAula[] =>
    [...lista].sort(
      (a, b) =>
        ordemDiaIndex(a.dia, config) - ordemDiaIndex(b.dia, config) ||
        (ordemHorario.get(normalizar(a.horario)) ?? 999) -
          (ordemHorario.get(normalizar(b.horario)) ?? 999) ||
        a.turma.localeCompare(b.turma, 'pt-BR', { numeric: true })
    );
  const exemplosDe = (lista: RegistroAula[]) => ordenarCelulas(lista).slice(0, 3);

  const regulares = registros.filter(
    (r) => r.tipo === 'regular' && !ehRegistroFixo(r)
  );

  const siglasCadastradas = new Map<string, MateriaEntry>();
  materias.forEach((m) => siglasCadastradas.set(normalizar(m.sigla), m));
  const nomeMateria = (sigla: string): string =>
    siglasCadastradas.get(normalizar(sigla))?.nome ||
    MATERIAS_CONHECIDAS[normalizar(sigla)] ||
    cleanSigla(sigla);

  // Cadastro de professores por identidade (nome sem a sigla).
  const cadastroPorIdentidade = new Map<string, EmailEntry>();
  emailEntries.forEach((entry) => {
    const nome = entry.nome.trim();
    if (!nome) return;
    const identidade = nomeProfessorNorm(nome);
    if (identidade && !cadastroPorIdentidade.has(identidade)) {
      cadastroPorIdentidade.set(identidade, entry);
    }
  });

  // Aulas regulares por professor (identidade) e por sigla.
  interface InfoProfessorGrade {
    rotulos: Map<string, number>;
    aulas: RegistroAula[];
    turmas: Set<string>;
    siglas: Set<string>;
  }
  const professoresGrade = new Map<string, InfoProfessorGrade>();
  const aulasSemNome: RegistroAula[] = [];
  const porSiglaGrade = new Map<
    string,
    { sigla: string; aulas: RegistroAula[]; turmas: Set<string>; rotulos: Set<string> }
  >();

  regulares.forEach((r) => {
    const rotulo = r.professor.trim().replace(/\s+/g, ' ');
    const sigla = cleanSigla(materiaDoRotulo(rotulo));
    const identidade = nomeProfessorNorm(rotulo);
    // Célula só com a sigla ("MAT"): aula sem nome de professor.
    const soSigla =
      !sigla &&
      Boolean(
        siglasCadastradas.has(normalizar(rotulo)) ||
          MATERIAS_CONHECIDAS[normalizar(rotulo)]
      );
    if (soSigla || !identidade) {
      aulasSemNome.push(r);
    } else {
      const info: InfoProfessorGrade = professoresGrade.get(identidade) || {
        rotulos: new Map(),
        aulas: [],
        turmas: new Set(),
        siglas: new Set(),
      };
      info.rotulos.set(rotulo, (info.rotulos.get(rotulo) || 0) + 1);
      info.aulas.push(r);
      info.turmas.add(r.turma.trim());
      if (sigla) info.siglas.add(sigla);
      professoresGrade.set(identidade, info);
    }
    if (sigla) {
      const chave = normalizar(sigla);
      const info = porSiglaGrade.get(chave) || {
        sigla,
        aulas: [],
        turmas: new Set(),
        rotulos: new Set(),
      };
      info.aulas.push(r);
      info.turmas.add(r.turma.trim());
      info.rotulos.add(rotulo);
      porSiglaGrade.set(chave, info);
    }
  });

  const rotuloPrincipal = (info: InfoProfessorGrade): string =>
    [...info.rotulos.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '';

  // Professores citados só em bloco fixo (GC/MU/IC/pré-médio...).
  const citadosEmFixo = new Map<string, RegistroAula[]>();
  registros
    .filter((r) => ehRegistroFixo(r))
    .forEach((r) => {
      const texto = buildCellText(r.professor, r.salaRef, r.tipo, r.textoOriginal);
      professoresDaCelula(texto).forEach((citado) => {
        const lista = citadosEmFixo.get(citado) || [];
        lista.push(r);
        citadosEmFixo.set(citado, lista);
      });
    });

  const itensPorTipo = new Map<TipoProblemaAuditoria, ItemAuditoria[]>();
  const adicionar = (item: ItemAuditoria) => {
    const lista = itensPorTipo.get(item.tipo) || [];
    lista.push(item);
    itensPorTipo.set(item.tipo, lista);
  };

  // 1) Professor na grade sem cadastro (+ aula só com a sigla).
  professoresGrade.forEach((info, identidade) => {
    if (cadastroPorIdentidade.has(identidade)) return;
    const rotulo = rotuloPrincipal(info);
    const sigla = cleanSigla(materiaDoRotulo(rotulo));
    adicionar({
      id: `prof-sem-cadastro-${identidade}`,
      tipo: 'professor-nao-cadastrado',
      severidade: 'aviso',
      titulo: capitalize(rotulo),
      detalhe: `${plural(info.aulas.length, 'aula', 'aulas')} na grade (${listar(
        [...info.turmas].sort()
      )}), mas não está no cadastro de professores desta escola. Sem cadastro, o envio de horário/e-mail não alcança esse professor.`,
      acoes: [
        {
          rotulo: 'Cadastrar professor',
          aba: 'professores',
          cadastrarProfessor: rotulo,
          sigla: sigla || undefined,
        },
        {
          rotulo: 'Ver aulas na grade',
          aba: 'grade',
          professores: [...info.rotulos.keys()],
        },
      ],
      exemplos: exemplosDe(info.aulas),
      totalExemplos: info.aulas.length,
    });
  });
  if (aulasSemNome.length) {
    const siglas = [...new Set(aulasSemNome.map((r) => r.professor.trim()))];
    adicionar({
      id: 'aula-sem-nome-professor',
      tipo: 'professor-nao-cadastrado',
      severidade: 'erro',
      titulo: `Aula sem nome de professor (${listar(siglas)})`,
      detalhe: `${plural(
        aulasSemNome.length,
        'célula da grade traz',
        'células da grade trazem'
      )} só a sigla, sem o nome de quem dá a aula (${listar(
        [...new Set(aulasSemNome.map((r) => r.turma.trim()))].sort()
      )}). Abra a célula e complete o professor.`,
      acoes: [],
      exemplos: exemplosDe(aulasSemNome),
      totalExemplos: aulasSemNome.length,
    });
  }

  // 2) Matéria da grade sem cadastro (sigla conhecida) e
  // 7) sigla desconhecida (grade, cadastro de professores, carga-alvo).
  interface InfoSiglaDesconhecida {
    sigla: string;
    aulas: RegistroAula[];
    rotulosGrade: Set<string>;
    noCadastroProfessores: string[];
    naCargaAlvo: string[];
  }
  const siglasDesconhecidas = new Map<string, InfoSiglaDesconhecida>();
  const registrarSiglaDesconhecida = (
    sigla: string
  ): InfoSiglaDesconhecida => {
    const chave = normalizar(sigla);
    const info = siglasDesconhecidas.get(chave) || {
      sigla: cleanSigla(sigla),
      aulas: [],
      rotulosGrade: new Set(),
      noCadastroProfessores: [],
      naCargaAlvo: [],
    };
    siglasDesconhecidas.set(chave, info);
    return info;
  };
  const ehDesconhecida = (sigla: string): boolean =>
    Boolean(sigla) &&
    !siglasCadastradas.has(normalizar(sigla)) &&
    !MATERIAS_CONHECIDAS[normalizar(sigla)];

  porSiglaGrade.forEach((info, chave) => {
    if (siglasCadastradas.has(chave)) return;
    if (MATERIAS_CONHECIDAS[chave]) {
      adicionar({
        id: `materia-sem-cadastro-${chave}`,
        tipo: 'materia-sem-cadastro',
        severidade: 'aviso',
        titulo: `${nomeMateria(info.sigla)} (${info.sigla})`,
        detalhe: `${plural(info.aulas.length, 'aula', 'aulas')} na grade (${listar(
          [...info.turmas].sort()
        )}), mas a sigla ${info.sigla} não está no cadastro de matérias desta escola.`,
        acoes: [
          {
            rotulo: 'Cadastrar matéria',
            aba: 'materias',
            cadastrarMateriaSigla: info.sigla,
            cadastrarMateriaNome: nomeMateria(info.sigla),
          },
          {
            rotulo: 'Ver aulas na grade',
            aba: 'grade',
            professores: [...info.rotulos],
          },
        ],
        exemplos: exemplosDe(info.aulas),
        totalExemplos: info.aulas.length,
      });
    } else {
      const desconhecida = registrarSiglaDesconhecida(info.sigla);
      desconhecida.aulas.push(...info.aulas);
      info.rotulos.forEach((rotulo) => desconhecida.rotulosGrade.add(rotulo));
    }
  });
  emailEntries.forEach((entry) => {
    // Rótulo coletivo no cadastro ("CULTURA HIP-HOP") não é professor
    // nem sigla de matéria.
    if (!nomeProfessorNorm(entry.nome.trim())) return;
    const sigla = cleanSigla(materiaDoRotulo(entry.nome.trim()));
    if (ehDesconhecida(sigla)) {
      registrarSiglaDesconhecida(sigla).noCadastroProfessores.push(
        entry.nome.trim()
      );
    }
  });
  cargaAlvo.forEach((entry) => {
    if (ehDesconhecida(entry.sigla)) {
      registrarSiglaDesconhecida(entry.sigla).naCargaAlvo.push(
        `${entry.turma} (${plural(entry.aulasSemana, 'aula/semana', 'aulas/semana')})`
      );
    }
  });
  siglasDesconhecidas.forEach((info, chave) => {
    const fontes: string[] = [];
    if (info.aulas.length) {
      fontes.push(
        `${plural(info.aulas.length, 'aula', 'aulas')} na grade (${listar(
          [...info.rotulosGrade].map(capitalize)
        )})`
      );
    }
    if (info.noCadastroProfessores.length) {
      fontes.push(
        `cadastro de professores (${listar(
          info.noCadastroProfessores.map(capitalize)
        )})`
      );
    }
    if (info.naCargaAlvo.length) {
      fontes.push(`carga-alvo (${listar(info.naCargaAlvo)})`);
    }
    const acoes: AcaoAuditoria[] = [
      {
        rotulo: 'Cadastrar matéria',
        aba: 'materias',
        cadastrarMateriaSigla: info.sigla,
      },
    ];
    if (info.noCadastroProfessores.length) {
      acoes.push({
        rotulo: 'Ver no cadastro de professores',
        aba: 'professores',
        buscaProfessor: info.sigla,
      });
    }
    if (info.naCargaAlvo.length) {
      acoes.push({ rotulo: 'Ver carga-alvo', aba: 'gerador' });
    }
    adicionar({
      id: `sigla-desconhecida-${chave}`,
      tipo: 'sigla-desconhecida',
      severidade: 'aviso',
      titulo: `Sigla ${info.sigla}`,
      detalhe: `Aparece em ${fontes.join('; ')}. Não está no cadastro de matérias nem é uma sigla conhecida — confira se é erro de digitação ou cadastre a matéria.`,
      acoes,
      exemplos: exemplosDe(info.aulas),
      totalExemplos: info.aulas.length,
    });
  });

  // 3) Matéria cadastrada sem professor cadastrado com a sigla.
  const siglasComProfessorCadastrado = new Set<string>();
  emailEntries.forEach((entry) => {
    if (!nomeProfessorNorm(entry.nome.trim())) return;
    const sigla = cleanSigla(materiaDoRotulo(entry.nome.trim()));
    if (sigla) siglasComProfessorCadastrado.add(normalizar(sigla));
  });
  materias.forEach((materia) => {
    const chave = normalizar(materia.sigla);
    if (siglasComProfessorCadastrado.has(chave)) return;
    const naGrade = porSiglaGrade.get(chave);
    adicionar({
      id: `materia-sem-professor-${chave}`,
      tipo: 'materia-sem-professor',
      severidade: 'aviso',
      titulo: `${materia.nome} (${cleanSigla(materia.sigla)})`,
      detalhe: naGrade
        ? `${plural(naGrade.aulas.length, 'aula', 'aulas')} na grade (${listar(
            [...naGrade.rotulos].map(capitalize)
          )}), mas nenhum professor cadastrado com a sigla ${cleanSigla(
            materia.sigla
          )}.`
        : `Sem aulas na grade e sem professor cadastrado com a sigla ${cleanSigla(
            materia.sigla
          )}.`,
      acoes: [
        {
          rotulo: 'Cadastrar professor da matéria',
          aba: 'professores',
          cadastrarProfessor: '',
          sigla: cleanSigla(materia.sigla),
        },
        {
          rotulo: 'Ver no cadastro de matérias',
          aba: 'materias',
          buscaMateria: cleanSigla(materia.sigla),
        },
      ],
      exemplos: naGrade ? exemplosDe(naGrade.aulas) : [],
      totalExemplos: naGrade?.aulas.length || 0,
    });
  });

  // 4) Professor cadastrado sem aula regular.
  cadastroPorIdentidade.forEach((entry, identidade) => {
    if (professoresGrade.has(identidade)) return;
    const nome = entry.nome.trim().replace(/\s+/g, ' ');
    const emFixo = citadosEmFixo.get(identidade) || [];
    adicionar({
      id: `prof-sem-aula-${identidade}`,
      tipo: 'professor-sem-aula',
      severidade: 'aviso',
      titulo: capitalize(nome),
      detalhe: emFixo.length
        ? `Cadastrado, sem aula regular na grade — só aparece citado em bloco fixo (${plural(
            emFixo.length,
            'célula',
            'células'
          )}: ${listar(
            [...new Set(emFixo.map((r) => `${getLabelDia(r.dia, config)}, ${r.horario}`))],
            3
          )}).`
        : 'Cadastrado, mas não aparece em nenhuma aula da grade desta escola.',
      acoes: [
        {
          rotulo: 'Ver no cadastro de professores',
          aba: 'professores',
          buscaProfessor: nome,
        },
      ],
      exemplos: exemplosDe(emFixo),
      totalExemplos: emFixo.length,
    });
  });

  // 5/6) Carga-alvo × grade, por turma + matéria.
  if (cargaAlvo.length) {
    const esperado = new Map<
      string,
      { turma: string; sigla: string; aulas: number; professores: Set<string> }
    >();
    cargaAlvo.forEach((entry) => {
      const chave = `${normalizar(entry.turma)}|${normalizar(entry.sigla)}`;
      const info = esperado.get(chave) || {
        turma: entry.turma,
        sigla: cleanSigla(entry.sigla),
        aulas: 0,
        professores: new Set(),
      };
      info.aulas += entry.aulasSemana;
      if (entry.professor.trim()) info.professores.add(entry.professor.trim());
      esperado.set(chave, info);
    });
    const naGradePorTurmaSigla = new Map<string, RegistroAula[]>();
    regulares.forEach((r) => {
      const sigla = cleanSigla(materiaDoRotulo(r.professor.trim()));
      if (!sigla) return;
      const chave = `${normalizar(r.turma)}|${normalizar(sigla)}`;
      const lista = naGradePorTurmaSigla.get(chave) || [];
      lista.push(r);
      naGradePorTurmaSigla.set(chave, lista);
    });

    esperado.forEach((info, chave) => {
      const aulasGrade = naGradePorTurmaSigla.get(chave) || [];
      if (aulasGrade.length === info.aulas) return;
      const rotuloMateria = `${nomeMateria(info.sigla)} (${info.sigla})`;
      const responsavel = info.professores.size
        ? ` Professor da carga-alvo: ${listar(
            [...info.professores].map(capitalize)
          )}.`
        : ' A linha da carga-alvo também está sem professor responsável.';
      if (aulasGrade.length === 0) {
        adicionar({
          id: `turma-sem-materia-${chave}`,
          tipo: 'turma-sem-materia-esperada',
          severidade: 'erro',
          titulo: `Turma ${info.turma} sem ${rotuloMateria}`,
          detalhe: `A carga-alvo pede ${plural(
            info.aulas,
            'aula/semana',
            'aulas/semana'
          )} de ${rotuloMateria} no ${info.turma}, mas a grade não tem nenhuma.${responsavel}`,
          acoes: [
            { rotulo: 'Ver carga-alvo', aba: 'gerador' },
            { rotulo: 'Ver turma na grade', aba: 'grade', turma: info.turma },
          ],
          exemplos: [],
          totalExemplos: 0,
        });
      } else {
        const diferenca = info.aulas - aulasGrade.length;
        adicionar({
          id: `carga-divergente-${chave}`,
          tipo: 'carga-divergente',
          severidade: 'aviso',
          titulo: `${rotuloMateria} no ${info.turma}: carga-alvo ${info.aulas} × grade ${aulasGrade.length}`,
          detalhe:
            diferenca > 0
              ? `Faltam ${plural(diferenca, 'aula', 'aulas')} de ${rotuloMateria} no ${info.turma} para fechar a carga-alvo (${info.aulas}/semana).${responsavel}`
              : `A grade tem ${plural(
                  -diferenca,
                  'aula',
                  'aulas'
                )} de ${rotuloMateria} no ${info.turma} acima da carga-alvo (${info.aulas}/semana).${responsavel}`,
          acoes: [
            { rotulo: 'Ver carga-alvo', aba: 'gerador' },
            { rotulo: 'Ver turma na grade', aba: 'grade', turma: info.turma },
          ],
          exemplos: exemplosDe(aulasGrade),
          totalExemplos: aulasGrade.length,
        });
      }
    });
  }

  // 8) Sala fora do cadastro — só com cadastro de salas de verdade.
  const salasNaGrade = new Map<string, { sala: string; aulas: RegistroAula[] }>();
  registros.forEach((r) => {
    const sala = r.salaRef.trim().replace(/\s+/g, ' ');
    if (!sala) return;
    const chave = normalizar(sala);
    const info = salasNaGrade.get(chave) || { sala, aulas: [] };
    info.aulas.push(r);
    salasNaGrade.set(chave, info);
  });
  if (salasCadastradas.length) {
    const cadastradas = new Set(salasCadastradas.map((s) => normalizar(s)));
    salasNaGrade.forEach((info, chave) => {
      if (cadastradas.has(chave)) return;
      adicionar({
        id: `sala-nao-cadastrada-${chave}`,
        tipo: 'sala-nao-cadastrada',
        severidade: 'aviso',
        titulo: capitalize(info.sala),
        detalhe: `${plural(
          info.aulas.length,
          'aula usa',
          'aulas usam'
        )} esta sala, que não está no cadastro de salas. Abra uma célula para corrigir o nome ou cadastre a sala.`,
        acoes: [],
        exemplos: exemplosDe(info.aulas),
        totalExemplos: info.aulas.length,
      });
    });
  }

  const grupos: GrupoAuditoria[] = GRUPOS.map((grupo) => ({
    ...grupo,
    itens: (itensPorTipo.get(grupo.tipo) || []).sort((a, b) =>
      a.titulo.localeCompare(b.titulo, 'pt-BR', { sensitivity: 'base' })
    ),
  }));
  const total = grupos.reduce((soma, grupo) => soma + grupo.itens.length, 0);

  return {
    grupos,
    total,
    limpo: total === 0,
    resumo: {
      aulasRegulares: regulares.length,
      professoresNaGrade: professoresGrade.size,
      professoresCadastrados: cadastroPorIdentidade.size,
      materiasCadastradas: materias.length,
      siglasNaGrade: porSiglaGrade.size,
      linhasCargaAlvo: cargaAlvo.length,
      cargaAlvoVerificada: cargaAlvo.length > 0,
      salasVerificadas: salasCadastradas.length > 0,
      salasNaGrade: salasNaGrade.size,
    },
  };
}
