import { describe, expect, test } from 'bun:test';
import { getDefaultRegistros } from '../src/data/defaultSchedule';
import { detectarConflitosGrade } from '../src/utils/geradorHorario';
import { RegistroAula } from '../src/types/schedule';

function aula(
  turma: string,
  professor: string,
  salaRef = '',
  extra: Partial<RegistroAula> = {}
): RegistroAula {
  return {
    dia: 'terça-feira',
    horario: '4°',
    turma,
    professor,
    salaRef,
    tipo: 'regular',
    ...extra,
  };
}

describe('alerta de conflitos na grade manual', () => {
  test('professor em duas turmas no mesmo horário é sinalizado', () => {
    const conflitos = detectarConflitosGrade([
      aula('6A', 'MAT JORDAN', 'SALA A'),
      aula('7B', 'CIE JORDAN', 'SALA B'),
      aula('8C', 'HIST MEL', 'SALA C'),
    ]);
    expect(conflitos.length).toBe(1);
    expect(conflitos[0].tipo).toBe('professor');
    expect(conflitos[0].recurso).toBe('Prof. Jordan');
    expect(conflitos[0].diaLabel).toBe('Terça');
    expect(conflitos[0].horario).toBe('4°');
    expect(conflitos[0].ocorrencias.map((o) => o.turma)).toEqual(['6A', '7B']);
  });

  test('sala em duas turmas no mesmo horário é sinalizada', () => {
    const conflitos = detectarConflitosGrade([
      aula('6A', 'MAT JORDAN', 'SALA CLEMENTINA DE JESUS'),
      aula('7B', 'EF MÁRCIO', 'SALA CLEMENTINA DE JESUS'),
    ]);
    expect(conflitos.length).toBe(1);
    expect(conflitos[0].tipo).toBe('sala');
    expect(conflitos[0].recurso).toBe('SALA CLEMENTINA DE JESUS');
    expect(conflitos[0].ocorrencias.map((o) => o.turma)).toEqual(['6A', '7B']);
  });

  test('sem sobreposição, nenhum conflito (mesmo professor/sala em horários diferentes)', () => {
    const conflitos = detectarConflitosGrade([
      aula('6A', 'MAT JORDAN', 'SALA A'),
      aula('7B', 'MAT JORDAN', 'SALA A', { horario: '5°' }),
      aula('7B', 'CIE KÊNIA', 'SALA B'),
    ]);
    expect(conflitos).toEqual([]);
  });

  test('bloco fixo ocupa professor e sala (MU contra aula regular)', () => {
    const conflitos = detectarConflitosGrade([
      aula('6A', 'MU - MEL E LUIZ', 'SALA LÉLIA GONZALEZ', {
        tipo: 'especial',
        textoOriginal: 'MU - MEL E LUIZ (SALA LÉLIA GONZALEZ)',
      }),
      aula('7B', 'HIST MEL', 'SALA LÉLIA GONZALEZ'),
    ]);
    expect(conflitos.map((c) => c.tipo).sort()).toEqual(['professor', 'sala']);
    const prof = conflitos.find((c) => c.tipo === 'professor');
    expect(prof?.recurso).toBe('Prof. Mel');
  });

  test('bloco coletivo não gera conflito de professor', () => {
    const conflitos = detectarConflitosGrade([
      aula('6A', 'VIVÊNCIA', '', {
        tipo: 'especial',
        textoOriginal: 'VIVÊNCIA',
      }),
      aula('7B', 'VIVÊNCIA', '', {
        tipo: 'especial',
        textoOriginal: 'VIVÊNCIA',
      }),
    ]);
    expect(conflitos).toEqual([]);
  });

  test('dados reais da EMPMC: 4 choques de sala na terça, zero de professor', () => {
    const conflitos = detectarConflitosGrade(getDefaultRegistros());
    expect(conflitos.filter((c) => c.tipo === 'professor')).toEqual([]);
    const salas = conflitos.filter((c) => c.tipo === 'sala');
    expect(salas.length).toBe(4);
    expect(
      salas.map(
        (c) =>
          `${c.diaLabel} ${c.horario} ${c.recurso} ${c.ocorrencias
            .map((o) => o.turma)
            .join('×')}`
      )
    ).toEqual([
      'Terça 4° SALA CLEMENTINA DE JESUS 6A×7B',
      'Terça 6° SALA LÉLIA GONZALEZ 7B×8C',
      'Terça 7° SALA LÉLIA GONZALEZ 7B×8D',
      'Terça 8° SALA LÉLIA GONZALEZ 6A×9F',
    ]);
  });
});
