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

import { montarMesCalendario } from '../src/utils/compromissos';
import {
  itensDomingosOcultos,
  notaDomingosOcultos,
  semanasParaImpressao,
} from '../src/utils/impressao';
import { CompromissoItem, FeriadoItem } from '../src/types/schedule';

describe('ocultar domingo na impressão do calendário', () => {
  // Março/2027: domingos nos dias 7, 14, 21 e 28.
  const compromissos: CompromissoItem[] = [
    { id: 'c1', titulo: 'Reunião de domingo', tipo: 'reuniao', dataBR: '07/03/2027' },
    { id: 'c2', titulo: 'Festa', tipo: 'evento', dataBR: '14/03/2027' },
    { id: 'c3', titulo: 'Avaliação', tipo: 'avaliacao', dataBR: '08/03/2027' },
  ];
  const feriados: FeriadoItem[] = [
    { id: 'f1', dataBR: '21/03/2027', descricao: 'Data de domingo', tipo: 'marco' },
    { id: 'f2', dataBR: '10/03/2027', descricao: 'Recesso', tipo: 'recesso' },
  ];
  const mes = montarMesCalendario(2027, 2, feriados, compromissos);

  test('sem a opção, semanas continuam domingo a sábado (7 colunas)', () => {
    const semanas = semanasParaImpressao(mes.semanas, false);
    expect(semanas).toBe(mes.semanas);
    semanas.forEach((semana) => expect(semana).toHaveLength(7));
    expect(semanas[0][0].data.getDay()).toBe(0);
  });

  test('com a opção, só segunda a sábado (6 colunas, nenhum domingo)', () => {
    const semanas = semanasParaImpressao(mes.semanas, true);
    expect(semanas).toHaveLength(mes.semanas.length);
    semanas.forEach((semana) => {
      expect(semana).toHaveLength(6);
      expect(semana[0].data.getDay()).toBe(1); // segunda
      expect(semana[5].data.getDay()).toBe(6); // sábado
      semana.forEach((celula) => expect(celula.data.getDay()).not.toBe(0));
    });
    // Todos os dias do mês de segunda a sábado continuam na folha.
    const diasDoMes = semanas
      .flat()
      .filter((c) => c.mesAtual)
      .map((c) => c.dia)
      .sort((a, b) => a - b);
    expect(diasDoMes).toEqual(
      Array.from({ length: 31 }, (_, i) => i + 1).filter(
        (dia) => ![7, 14, 21, 28].includes(dia)
      )
    );
  });

  test('conta compromissos e datas dos domingos do mês', () => {
    expect(itensDomingosOcultos(mes.semanas)).toEqual({
      compromissos: 2,
      datas: 1,
      total: 3,
    });
  });

  test('nota avisa o que ficou fora, no singular e no plural', () => {
    expect(
      notaDomingosOcultos({ compromissos: 2, datas: 1, total: 3 })
    ).toBe(
      'Domingos ocultos nesta folha: 2 compromissos e 1 data do calendário — veja na tela do app.'
    );
    expect(notaDomingosOcultos({ compromissos: 1, datas: 0, total: 1 })).toBe(
      'Domingos ocultos nesta folha: 1 compromisso — veja na tela do app.'
    );
    expect(notaDomingosOcultos({ compromissos: 0, datas: 2, total: 2 })).toBe(
      'Domingos ocultos nesta folha: 2 datas do calendário — veja na tela do app.'
    );
  });

  test('sem item em domingo, sem nota', () => {
    const limpo = montarMesCalendario(2027, 2, [], [
      { id: 'c9', titulo: 'Conselho', tipo: 'conselho', dataBR: '09/03/2027' },
    ]);
    expect(itensDomingosOcultos(limpo.semanas).total).toBe(0);
    expect(notaDomingosOcultos(itensDomingosOcultos(limpo.semanas))).toBeNull();
  });

  test('domingo de outro mês que completa a grade não conta', () => {
    // Fevereiro/2027 começa numa segunda: a grade abre no domingo 31/01.
    const fev = montarMesCalendario(
      2027,
      1,
      [{ id: 'fx', dataBR: '31/01/2027', descricao: 'Fora do mês', tipo: 'marco' }],
      [{ id: 'cx', titulo: 'Fora do mês', tipo: 'outro', dataBR: '31/01/2027' }]
    );
    expect(fev.semanas[0][0].data.getDay()).toBe(0);
    expect(fev.semanas[0][0].mesAtual).toBe(false);
    expect(itensDomingosOcultos(fev.semanas).total).toBe(0);
  });
});
