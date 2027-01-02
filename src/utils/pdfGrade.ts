import {
  EscolaConfig,
  MateriaEntry,
  RegistroAula,
  TipoRegistro,
} from '../types/schedule';
import { nomeProfessorNorm } from './faltaSubstituicao';
import { montarGradeProfessor } from './gradeProfessor';
import { MATERIAS_CONHECIDAS, cleanSigla } from './materiasCadastro';
import {
  buildCellText,
  getHorarioAula,
  getLabelDia,
  normalizar,
  ordemDiaIndex,
} from './scheduleParser';

/*
 * Montagem das páginas do PDF da grade (item 7/10).
 *
 * Uma página por turma ou por professor, matriz dias × horários da
 * escola ativa. Este módulo é puro (sem jsPDF): devolve as páginas já
 * formatadas em texto para o pdfExporter desenhar e para os testes
 * conferirem a montagem sem gerar arquivo.
 *
 * Escolha de biblioteca: jsPDF + jspdf-autotable já estavam no projeto
 * (exportação filtrada existente) — peso novo zero, sem backend e sem
 * depender da impressão do navegador (que varia por aparelho). O PDF
 * sai sempre claro, pensado para impressão A4.
 *
 * Semântica reaproveitada: professor usa montarGradeProfessor (aula
 * regular + bloco fixo citado ocupa; coletivo não ocupa; janela entre
 * ocupações). Turma mostra todos os registros da turma, inclusive
 * atividades especiais (vivência, conexão etc.), como na grade da tela.
 */

export type ModoPdfGrade = 'turma' | 'professor';

export type TipoCelulaPdfGrade = TipoRegistro | 'vazia' | 'janela';

export interface CelulaPdfGrade {
  /** Texto pronto da célula, linhas separadas por \n. */
  texto: string;
  vazia: boolean;
  tipo: TipoCelulaPdfGrade;
  /** Rótulo do professor (ex.: "CIE KÊNIA") para a cor de fundo, se houver. */
  corChave: string | null;
}

export interface LinhaPdfGrade {
  horario: string;
  /** "07:00–07:50" ou '' quando a config não tem a faixa. */
  faixa: string;
  celulas: CelulaPdfGrade[];
}

export interface PaginaPdfGrade {
  modo: ModoPdfGrade;
  /** Turma ("6A") ou rótulo do professor ("CIE KÊNIA"). */
  chave: string;
  titulo: string;
  subtitulo: string;
  /** Rótulos dos dias (colunas), na ordem da semana. */
  dias: string[];
  linhas: LinhaPdfGrade[];
  /** Registros contados na página (aulas + blocos, conforme o modo). */
  totalAulas: number;
  /** Células dia×horário com pelo menos um registro. */
  celulasOcupadas: number;
}

export interface EntradaPdfGrade {
  registros: RegistroAula[];
  config: EscolaConfig;
  /** Cadastro de matérias da escola (sigla -> nome), se houver. */
  materias?: MateriaEntry[];
  modo: ModoPdfGrade;
  /** Turma/professor específico; null/undefined = todas/todos. */
  selecao?: string | null;
  /**
   * Universo de professores (grade + cadastro, ex.: mergeProfessores).
   * Sem ele, usa os rótulos regulares presentes nos registros.
   */
  professores?: string[];
}

/** Nome da matéria pela sigla: cadastro da escola, conhecidas, ou a sigla. */
export function nomeMateriaPdf(
  sigla: string,
  materias: MateriaEntry[] = []
): string {
  const limpa = cleanSigla(sigla);
  if (!limpa) return '';
  const doCadastro = materias.find(
    (m) => normalizar(m.sigla) === normalizar(limpa)
  );
  if (doCadastro?.nome.trim()) return doCadastro.nome.trim();
  return MATERIAS_CONHECIDAS[normalizar(limpa)] || limpa;
}

/**
 * "CIE KÊNIA" -> { sigla: "CIE", nome: "KÊNIA" }. Rótulo de uma palavra
 * só devolve sigla vazia e o próprio rótulo como nome.
 */
export function separarSiglaNome(rotulo: string): {
  sigla: string;
  nome: string;
} {
  const partes = String(rotulo || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (partes.length <= 1) return { sigla: '', nome: partes[0] || '' };
  return { sigla: partes[0], nome: partes.slice(1).join(' ') };
}

function salaDoRegistro(registro: RegistroAula): string {
  const sala = String(registro.salaRef || '').trim();
  if (sala) return sala;
  const texto = buildCellText(
    registro.professor,
    registro.salaRef,
    registro.tipo,
    registro.textoOriginal
  );
  const entreParenteses = texto.match(/\(([^)]*)\)\s*$/);
  return entreParenteses ? entreParenteses[1].trim() : '';
}

function rotuloSemSala(registro: RegistroAula): string {
  const texto = buildCellText(
    registro.professor,
    registro.salaRef,
    registro.tipo,
    registro.textoOriginal
  );
  return texto.replace(/\s*\([^)]*\)\s*$/, '').trim() || registro.professor.trim();
}

/**
 * Linha principal de um registro na página da turma:
 * regular -> "Ciências — KÊNIA" (matéria por extenso + professor);
 * especial/acepate/substituição -> o rótulo completo da célula.
 */
export function descricaoRegistroPdf(
  registro: RegistroAula,
  materias: MateriaEntry[] = []
): string {
  if (registro.tipo === 'regular' && nomeProfessorNorm(registro.professor)) {
    const { sigla, nome } = separarSiglaNome(registro.professor);
    if (sigla && nome) return `${nomeMateriaPdf(sigla, materias)} — ${nome}`;
    return registro.professor.trim();
  }
  return rotuloSemSala(registro);
}

function celulaVazia(): CelulaPdfGrade {
  return { texto: '—', vazia: true, tipo: 'vazia', corChave: null };
}

function diasComExtras(
  config: EscolaConfig,
  registros: RegistroAula[]
): { dia: string; diaLabel: string }[] {
  const dias = config.dias.map((d) => ({ dia: d.nome, diaLabel: d.label }));
  registros.forEach((r) => {
    if (
      r.dia.trim() &&
      !dias.some((d) => normalizar(d.dia) === normalizar(r.dia))
    ) {
      dias.push({ dia: r.dia.trim(), diaLabel: getLabelDia(r.dia, config) });
    }
  });
  dias.sort(
    (a, b) => ordemDiaIndex(a.dia, config) - ordemDiaIndex(b.dia, config)
  );
  return dias;
}

function horariosComExtras(
  config: EscolaConfig,
  registros: RegistroAula[]
): { horario: string; faixa: string }[] {
  const horarios = config.horarios.map((h) => ({
    horario: h.rotulo,
    faixa: h.inicio && h.fim ? `${h.inicio}–${h.fim}` : '',
  }));
  registros.forEach((r) => {
    if (
      r.horario.trim() &&
      !horarios.some((h) => normalizar(h.horario) === normalizar(r.horario))
    ) {
      const tempo = getHorarioAula(r.horario, config);
      horarios.push({
        horario: r.horario.trim(),
        faixa: tempo.inicio !== '--:--' ? `${tempo.inicio}–${tempo.fim}` : '',
      });
    }
  });
  return horarios;
}

/** Turmas da escola: as da config (mesmo vazias) + extras dos registros. */
export function turmasPdfGrade(entrada: EntradaPdfGrade): string[] {
  const daConfig = entrada.config.turmas.map((t) => t.nome.trim()).filter(Boolean);
  const extras = [
    ...new Set(
      entrada.registros
        .map((r) => r.turma.trim())
        .filter(
          (t) =>
            t && !daConfig.some((c) => normalizar(c) === normalizar(t))
        )
    ),
  ].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
  return [...daConfig, ...extras];
}

/**
 * Professores para o PDF: universo informado (ou rótulos regulares da
 * grade), sem duplicar a mesma pessoa com siglas diferentes — a
 * identidade é o nome sem a sigla, como na grade do professor.
 */
export function professoresPdfGrade(entrada: EntradaPdfGrade): string[] {
  const universo =
    entrada.professores && entrada.professores.length
      ? entrada.professores
      : entrada.registros
          .filter((r) => r.tipo === 'regular')
          .map((r) => r.professor);
  const porNome = new Map<string, string>();
  [...universo]
    .map((nome) => String(nome || '').trim())
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }))
    .forEach((rotulo) => {
      // Rótulo coletivo ("CULTURA HIP-HOP", "VIVÊNCIA"...) pode vir na
      // lista de "professores" da grade, mas não é uma pessoa: sem
      // página para ele.
      const chave = nomeProfessorNorm(rotulo);
      if (chave && !porNome.has(chave)) porNome.set(chave, rotulo);
    });
  return [...porNome.values()];
}

function paginaTurma(
  entrada: EntradaPdfGrade,
  turma: string
): PaginaPdfGrade {
  const { registros, config } = entrada;
  const materias = entrada.materias || [];
  const daTurma = registros.filter(
    (r) =>
      normalizar(r.turma) === normalizar(turma) &&
      r.dia.trim() &&
      r.horario.trim()
  );
  const dias = diasComExtras(config, daTurma);
  const horarios = horariosComExtras(config, daTurma);

  const porCelula = new Map<string, RegistroAula[]>();
  daTurma.forEach((r) => {
    const chave = `${normalizar(r.dia)}|${normalizar(r.horario)}`;
    const lista = porCelula.get(chave) || [];
    lista.push(r);
    porCelula.set(chave, lista);
  });

  let celulasOcupadas = 0;
  const linhas: LinhaPdfGrade[] = horarios.map(({ horario, faixa }) => ({
    horario,
    faixa,
    celulas: dias.map(({ dia }) => {
      const lista = porCelula.get(`${normalizar(dia)}|${normalizar(horario)}`);
      if (!lista?.length) return celulaVazia();
      celulasOcupadas += 1;
      const ordenada = [...lista].sort((a, b) =>
        a.professor.localeCompare(b.professor, 'pt-BR', {
          sensitivity: 'base',
        })
      );
      const texto = ordenada
        .map((r) => {
          const sala = salaDoRegistro(r);
          const descricao = descricaoRegistroPdf(r, materias);
          return sala ? `${descricao}\n${sala}` : descricao;
        })
        .join('\n');
      const primeiro = ordenada[0];
      return {
        texto,
        vazia: false,
        tipo: primeiro.tipo,
        corChave:
          primeiro.tipo === 'regular' ? primeiro.professor.trim() : null,
      };
    }),
  }));

  return {
    modo: 'turma',
    chave: turma,
    titulo: `Turma ${turma}`,
    subtitulo:
      daTurma.length === 0
        ? 'Sem aulas registradas nesta turma'
        : `${daTurma.length} registro(s) na semana · ${celulasOcupadas} horário(s) ocupado(s)`,
    dias: dias.map((d) => d.diaLabel),
    linhas,
    totalAulas: daTurma.length,
    celulasOcupadas,
  };
}

function paginaProfessor(
  entrada: EntradaPdfGrade,
  professor: string
): PaginaPdfGrade {
  const materias = entrada.materias || [];
  const grade = montarGradeProfessor({
    registros: entrada.registros,
    professor,
    config: entrada.config,
  });

  const linhas: LinhaPdfGrade[] = grade.linhas.map((linha) => ({
    horario: linha.horario,
    faixa: linha.faixa,
    celulas: linha.celulas.map((celula) => {
      if (!celula.aulas.length) {
        return celula.estado === 'janela'
          ? { texto: 'janela', vazia: true, tipo: 'janela' as const, corChave: null }
          : celulaVazia();
      }
      const texto = celula.aulas
        .map((aula) => {
          const principal = aula.blocoFixo
            ? `${aula.turma} · ${aula.rotulo}`
            : `${aula.turma} · ${nomeMateriaPdf(aula.materia, materias) || aula.rotulo}`;
          return aula.sala ? `${principal}\n${aula.sala}` : principal;
        })
        .join('\n');
      const primeira = celula.aulas[0];
      return {
        texto,
        vazia: false,
        tipo: primeira.registro.tipo,
        corChave: primeira.blocoFixo ? null : professor,
      };
    }),
  }));

  const { sigla, nome } = separarSiglaNome(professor);
  const materia = sigla ? nomeMateriaPdf(sigla, materias) : '';
  const identificacao = materia && nome ? `${nome} (${materia})` : professor;
  const resumo =
    grade.totalAulas === 0
      ? 'Sem aulas registradas neste professor'
      : `${grade.totalAulas} aula(s)/bloco(s) na semana · dias: ${grade.diasTrabalhados.join(', ')}` +
        (grade.totalJanelas > 0 ? ` · ${grade.totalJanelas} janela(s)` : '');

  return {
    modo: 'professor',
    chave: professor,
    titulo: `Professor(a) ${identificacao}`,
    subtitulo: resumo,
    dias: grade.dias.map((d) => d.diaLabel),
    linhas,
    totalAulas: grade.totalAulas,
    celulasOcupadas: grade.totalHorariosOcupados,
  };
}

/**
 * Páginas do PDF na ordem de impressão. `selecao` específica que não
 * existe no universo devolve [] (a tela só oferece opções válidas).
 */
export function montarPaginasPdfGrade(
  entrada: EntradaPdfGrade
): PaginaPdfGrade[] {
  const selecao = entrada.selecao?.trim() || null;
  if (entrada.modo === 'turma') {
    const turmas = turmasPdfGrade(entrada).filter(
      (t) => !selecao || normalizar(t) === normalizar(selecao)
    );
    return turmas.map((turma) => paginaTurma(entrada, turma));
  }
  const professores = professoresPdfGrade(entrada).filter(
    (p) =>
      !selecao ||
      normalizar(p) === normalizar(selecao) ||
      (nomeProfessorNorm(p) &&
        nomeProfessorNorm(p) === nomeProfessorNorm(selecao))
  );
  return professores.map((professor) => paginaProfessor(entrada, professor));
}

function slug(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** Nome do arquivo baixado, ex.: "grade-empmc-2026-turma-6a.pdf". */
export function nomeArquivoPdfGrade(
  config: EscolaConfig,
  modo: ModoPdfGrade,
  selecao?: string | null
): string {
  const escola = slug(`${config.nomeEscola} ${config.anoLetivo}`) || 'escola';
  const alvo = selecao?.trim()
    ? `${modo}-${slug(selecao)}`
    : modo === 'turma'
      ? 'todas-as-turmas'
      : 'todos-os-professores';
  return `grade-${escola}-${alvo}.pdf`;
}
