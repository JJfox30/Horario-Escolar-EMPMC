/**
 * Lógica pura da impressão da grade e do calendário.
 *
 * A folha impressa é uma visão dedicada (não é a tela do app) desenhada
 * para PREENCHER a página inteira em uma folha só — em paisagem (o pedido
 * via `@page`) e também em retrato, porque o Chrome do Android pode ignorar
 * a orientação pedida e imprimir em retrato mesmo assim. Por isso nada aqui
 * fixa altura em mm de paisagem: a folha usa altura flexível (100% da área
 * útil) e as linhas da tabela esticam proporcionalmente; a fonte é
 * dimensionada no CSS por unidades de container (cqw/cqh), ou seja, pelo
 * espaço real da página que o navegador entregou.
 *
 * Aqui ficam só as contas que o React precisa saber antes de desenhar:
 * quantas linhas a grade tem, se a célula cabe em duas linhas
 * (professor + sala empilhados) e uma fonte de reserva (fallback) para
 * navegadores sem unidades de container.
 */

/** Crédito impresso na marca d'água e no rodapé de toda folha. */
export const CREDITO_IMPRESSAO = 'Criado por Jordan Felipe';

/**
 * A partir de quantas linhas de aula a célula da grade vira uma linha só
 * (professor e sala lado a lado, com reticências). Até esse limite — ex.:
 * EMTC com 5 dias × 5 aulas = 25 linhas — professor e sala empilham em
 * duas linhas e preenchem a célula. Acima — ex.: EMPMC com 5 × 9 = 45 —
 * uma linha só mantém a fonte legível numa página.
 */
export const LIMITE_LINHAS_DUAS_LINHAS = 30;

export interface DimensoesGradeImpressa {
  /** Linhas de aula (dias × horários), sem o cabeçalho da tabela. */
  linhas: number;
  /** true quando a célula empilha professor (linha 1) e sala (linha 2). */
  duasLinhas: boolean;
  /**
   * Fonte de reserva das células, em pt, estimada para A4 paisagem.
   * O tamanho final vem do CSS (cqw/cqh) e se adapta à orientação real.
   */
  fontePt: number;
  /** true quando a fonte precisou ficar pequena para caber numa página. */
  fontePequena: boolean;
}

/** Altura útil de referência do A4 paisagem com margem de 8 mm, em mm. */
const ALTURA_REFERENCIA_MM = 210 - 16;
/** Largura útil de referência do A4 paisagem com margem de 8 mm, em mm. */
const LARGURA_REFERENCIA_MM = 297 - 16;
const MM_PARA_PT = 72 / 25.4;

/**
 * Calcula o layout da grade impressa. A fonte de reserva espelha a fórmula
 * do CSS (`.print-grade-table`): limitada pela altura disponível por linha
 * e pela largura disponível por turma, entre 5,4 pt e 11,5 pt. Abaixo de
 * 6,5 pt sinaliza fontePequena para a folha avisar e sugerir o PDF por
 * turma.
 */
export function dimensoesGradeImpressa(
  dias: number,
  horarios: number,
  turmas: number
): DimensoesGradeImpressa {
  const linhas = Math.max(1, dias) * Math.max(1, horarios);
  const duasLinhas = linhas <= LIMITE_LINHAS_DUAS_LINHAS;
  // Fator de altura do CSS: célula de duas linhas pede fonte menor para as
  // duas linhas caberem na altura da linha da tabela.
  const fatorAltura = duasLinhas ? 38 : 58;
  const fontePorAlturaMm =
    ((fatorAltura / 100) * ALTURA_REFERENCIA_MM) / (linhas + 1);
  const fontePorLarguraMm =
    ((11 / 100) * LARGURA_REFERENCIA_MM) / Math.max(1, turmas);
  const fontePt = Math.min(
    11.5,
    Math.max(5.4, Math.min(fontePorAlturaMm, fontePorLarguraMm) * MM_PARA_PT)
  );
  return {
    linhas,
    duasLinhas,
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
 * Altura de cada semana do calendário impresso, em % da tabela, para as
 * semanas dividirem igualmente a altura que sobrar na página (retrato ou
 * paisagem), sem sobrar metade da folha em branco. O cabeçalho dos dias da
 * semana fica com o restante.
 */
export function alturaSemanaCalendarioPct(semanas: number): number {
  const cabecalhoPct = 6;
  return (100 - cabecalhoPct) / Math.max(1, semanas);
}

/** Célula mínima de um dia do mês, para a lógica de ocultar o domingo. */
export interface CelulaSemanaImpressao {
  data: Date;
  mesAtual: boolean;
  feriados: unknown[];
  compromissos: unknown[];
}

/**
 * Semanas do calendário impresso. Com `ocultarDomingo`, a coluna de
 * domingo sai e a folha mostra só segunda a sábado (6 colunas mais
 * largas); sem a opção, as semanas vão como estão (domingo a sábado).
 * A tela do calendário não muda — a opção é só da impressão.
 */
export function semanasParaImpressao<T extends CelulaSemanaImpressao>(
  semanas: T[][],
  ocultarDomingo: boolean
): T[][] {
  if (!ocultarDomingo) return semanas;
  return semanas.map((semana) =>
    semana.filter((celula) => celula.data.getDay() !== 0)
  );
}

export interface ItensDomingosOcultos {
  compromissos: number;
  datas: number;
  total: number;
}

/**
 * Quantos compromissos e datas do calendário (feriado/recesso/marco/
 * condicional) caem nos domingos DO MÊS impresso e ficariam fora da folha
 * ao ocultar o domingo. Serve para a nota discreta na folha — nada some
 * sem aviso. Domingos de outro mês que completam a grade não contam.
 */
export function itensDomingosOcultos(
  semanas: CelulaSemanaImpressao[][]
): ItensDomingosOcultos {
  let compromissos = 0;
  let datas = 0;
  semanas.flat().forEach((celula) => {
    if (celula.mesAtual && celula.data.getDay() === 0) {
      compromissos += celula.compromissos.length;
      datas += celula.feriados.length;
    }
  });
  return { compromissos, datas, total: compromissos + datas };
}

/**
 * Nota impressa quando há item em domingo oculto, ex.:
 * "Domingos ocultos nesta folha: 2 compromissos e 1 data do calendário —
 * veja na tela do app." Sem item em domingo, devolve null (sem nota).
 */
export function notaDomingosOcultos(
  itens: ItensDomingosOcultos
): string | null {
  if (itens.total === 0) return null;
  const partes: string[] = [];
  if (itens.compromissos > 0) {
    partes.push(
      itens.compromissos === 1
        ? '1 compromisso'
        : `${itens.compromissos} compromissos`
    );
  }
  if (itens.datas > 0) {
    partes.push(
      itens.datas === 1
        ? '1 data do calendário'
        : `${itens.datas} datas do calendário`
    );
  }
  return `Domingos ocultos nesta folha: ${partes.join(' e ')} — veja na tela do app.`;
}
