import { describe, expect, test } from 'bun:test';
import {
  alturaSemanaCalendarioPct,
  CREDITO_IMPRESSAO,
  dimensoesGradeImpressa,
  mesesParaImprimir,
} from '../src/utils/impressao';

describe('dimensoesGradeImpressa', () => {
  test('grade da EMTC (5 dias × 5 aulas × 9 turmas) empilha professor e sala', () => {
    const dim = dimensoesGradeImpressa(5, 5, 9);
    expect(dim.linhas).toBe(25);
    expect(dim.duasLinhas).toBe(true);
    // Fonte grande o bastante para preencher a página sem ficar miúda.
    expect(dim.fontePt).toBeGreaterThanOrEqual(8);
    expect(dim.fontePequena).toBe(false);
  });

  test('grade completa da EMPMC (5 dias × 9 aulas) cabe numa página, uma linha por célula', () => {
    const dim = dimensoesGradeImpressa(5, 9, 7);
    expect(dim.linhas).toBe(45);
    expect(dim.duasLinhas).toBe(false);
    expect(dim.fontePt).toBeGreaterThanOrEqual(5.4);
    expect(dim.fontePt).toBeLessThanOrEqual(11.5);
  });

  test('grade pequena (filtro) usa a fonte máxima e não sinaliza fonte pequena', () => {
    const dim = dimensoesGradeImpressa(1, 5, 3);
    expect(dim.fontePt).toBe(11.5);
    expect(dim.fontePequena).toBe(false);
  });

  test('muitas turmas reduzem a fonte e sinalizam fonte pequena', () => {
    const dim = dimensoesGradeImpressa(5, 9, 20);
    expect(dim.fontePequena).toBe(true);
    expect(dim.fontePt).toBeGreaterThanOrEqual(5.4);
  });

  test('valores degenerados não quebram', () => {
    const dim = dimensoesGradeImpressa(0, 0, 0);
    expect(dim.linhas).toBe(1);
    expect(dim.fontePt).toBeGreaterThan(0);
  });
});

describe('mesesParaImprimir', () => {
  test('um mês: só o mês exibido', () => {
    expect(mesesParaImprimir(2027, 1, 1)).toEqual([{ ano: 2027, mes: 1 }]);
  });

  test('sequência atravessa a virada do ano, um mês por página', () => {
    expect(mesesParaImprimir(2027, 10, 4)).toEqual([
      { ano: 2027, mes: 10 },
      { ano: 2027, mes: 11 },
      { ano: 2028, mes: 0 },
      { ano: 2028, mes: 1 },
    ]);
  });

  test('quantidade é limitada a 1–12', () => {
    expect(mesesParaImprimir(2027, 0, 0)).toHaveLength(1);
    expect(mesesParaImprimir(2027, 0, 99)).toHaveLength(12);
  });
});

describe('alturaSemanaCalendarioPct', () => {
  test('semanas + cabeçalho somam 100% da tabela (página preenchida)', () => {
    for (const semanas of [4, 5, 6]) {
      expect(6 + alturaSemanaCalendarioPct(semanas) * semanas).toBeCloseTo(100);
    }
  });

  test('mês de 5 semanas ganha células mais altas que o de 6', () => {
    expect(alturaSemanaCalendarioPct(5)).toBeGreaterThan(
      alturaSemanaCalendarioPct(6)
    );
  });
});

describe('crédito da impressão', () => {
  test('marca d’água e rodapé levam o texto exato', () => {
    expect(CREDITO_IMPRESSAO).toBe('Criado por Jordan Felipe');
  });
});
