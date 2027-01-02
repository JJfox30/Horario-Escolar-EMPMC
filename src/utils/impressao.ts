/**
 * Lógica pura da impressão em uma página A4 paisagem.
 *
 * A folha impressa é uma visão dedicada (não é a tela do app): a grade e o
 * calendário são desenhados para caber inteiros em UMA página A4 em modo
 * paisagem (297 × 210 mm), com margens de 8 mm. Aqui ficam só as contas de
 * tamanho — fonte e altura de linha — para a grade nunca cortar coluna nem
 * linha, mesmo com muitos dias/horários/turmas.
 */

/** Área útil da página A4 paisagem com margem de 8 mm, em mm. */
export const PAGINA_LARGURA_MM = 297 - 16;
export const PAGINA_ALTURA_MM = 210 - 16;

/** Altura reservada ao cabeçalho da folha da grade (título + subtítulo). */
const CABECALHO_GRADE_MM = 18;
/** Colunas fixas da grade impressa: dia + aula/horário. */
const COLUNAS_FIXAS_MM = 30;

export interface DimensoesGradeImpressa {
  /** Linhas de aula (dias × horários), sem o cabeçalho da tabela. */
  linhas: number;
  /** Altura de cada linha da tabela, em mm. */
  alturaLinhaMm: number;
  /** Fonte das células, em pt. */
  fontePt: number;
  /** true quando a fonte precisou ficar pequena para caber numa página. */
  fontePequena: boolean;
}

/**
 * Calcula fonte e altura de linha para a grade inteira caber numa página.
 * A fonte encolhe conforme o número de linhas e de turmas, com piso de
 * 5,2 pt (ainda legível impresso); abaixo de 6,5 pt sinaliza fontePequena
 * para a folha avisar e sugerir o PDF por turma.
 */
export function dimensoesGradeImpressa(
  dias: number,
  horarios: number,
  turmas: number
): DimensoesGradeImpressa {
  const linhas = Math.max(1, dias) * Math.max(1, horarios);
  const alturaUtil = PAGINA_ALTURA_MM - CABECALHO_GRADE_MM;
  // +1: linha de cabeçalho da tabela (nomes das turmas).
  const alturaLinhaMm = alturaUtil / (linhas + 1);
  const larguraColunaMm =
    (PAGINA_LARGURA_MM - COLUNAS_FIXAS_MM) / Math.max(1, turmas);
  const fontePorAltura = alturaLinhaMm * 1.55;
  const fontePorLargura = larguraColunaMm * 0.42;
  const fontePt = Math.min(
    9,
    Math.max(5.2, Math.min(fontePorAltura, fontePorLargura))
  );
  return {
    linhas,
    alturaLinhaMm,
    fontePt: Math.round(fontePt * 10) / 10,
    fontePequena: fontePt < 6.5,
  };
}

export interface MesReferencia {
  ano: number;
  /** 0 = janeiro … 11 = dezembro. */
  mes: number;
}

/**
 * Sequência de meses a imprimir a partir do mês exibido, um mês por página.
 * Quantidade limitada a 1–12 para não gerar impressão gigante sem querer.
 */
export function mesesParaImprimir(
  ano: number,
  mes: number,
  quantidade: number
): MesReferencia[] {
  const total = Math.min(12, Math.max(1, Math.floor(quantidade) || 1));
  return Array.from({ length: total }, (_, i) => {
    const data = new Date(ano, mes + i, 1);
    return { ano: data.getFullYear(), mes: data.getMonth() };
  });
}

/**
 * Altura de cada semana do calendário impresso, em mm, para o mês inteiro
 * (cabeçalho + dias da semana + semanas + legenda) caber numa página.
 */
export function alturaSemanaCalendarioMm(semanas: number): number {
  const cabecalhoMm = 18;
  const diasSemanaMm = 6;
  const legendaMm = 12;
  const alturaUtil =
    PAGINA_ALTURA_MM - cabecalhoMm - diasSemanaMm - legendaMm;
  return alturaUtil / Math.max(1, semanas);
}
