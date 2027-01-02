import { describe, expect, test } from 'bun:test';
import {
  alturaSemanaCalendarioMm,
  dimensoesGradeImpressa,
  mesesParaImprimir,
  PAGINA_ALTURA_MM,
} from '../src/utils/impressao';

describe('dimensoesGradeImpressa', () => {
  test('grade completa da EMPMC (5 dias × 9 aulas) cabe numa página', () => {
    const dim = dimensoesGradeImpressa(5, 9, 7);
    expect(dim.linhas).toBe(45);
    // Cabeçalho da folha (15mm) + tabela inteira dentro da área útil.
    expect(18 + dim.alturaLinhaMm * (dim.linhas + 1)).toBeLessThanOrEqual(
      PAGINA_ALTURA_MM + 0.01
    );
    expect(dim.fontePt).toBeGreaterThanOrEqual(5.2);
    expect(dim.fontePt).toBeLessThanOrEqual(9);
  });

  test('grade pequena usa fonte confortável e não sinaliza fonte pequena', () => {
    const dim = dimensoesGradeImpressa(1, 5, 3);
    expect(dim.fontePt).toBe(9);
    expect(dim.fontePequena).toBe(false);
  });

  test('muitas turmas reduzem a fonte e sinalizam fonte pequena', () => {
    const dim = dimensoesGradeImpressa(5, 9, 20);
    expect(dim.fontePequena).toBe(true);
    expect(dim.fontePt).toBeGreaterThanOrEqual(5.2);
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

describe('alturaSemanaCalendarioMm', () => {
  test('mês de 6 semanas + cabeçalho + legenda cabe numa página', () => {
    const altura = alturaSemanaCalendarioMm(6);
    expect(18 + 6 + altura * 6 + 12).toBeLessThanOrEqual(
      PAGINA_ALTURA_MM + 0.01
    );
    expect(altura).toBeGreaterThan(20);
  });

  test('mês de 5 semanas ganha células mais altas', () => {
    expect(alturaSemanaCalendarioMm(5)).toBeGreaterThan(
      alturaSemanaCalendarioMm(6)
    );
  });
});
