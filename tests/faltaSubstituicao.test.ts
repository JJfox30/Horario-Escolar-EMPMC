import { describe, expect, test } from 'bun:test';
import { getDefaultRegistros } from '../src/data/defaultSchedule';
import { RegistroAula } from '../src/types/schedule';
import { DEFAULT_ESCOLA_CONFIG } from '../src/utils/escolaConfig';
import {
  nomeProfessorNorm,
  simularFalta,
} from '../src/utils/faltaSubstituicao';
import { aggregateDados } from '../src/utils/scheduleParser';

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

const PROFESSORES = [
  'MAT JORDAN',
  'CIE KÊNIA',
  'PORT ANA',
  'HIST MEL',
  'GEO LUCIANA',
  'EF MÁRCIO',
];

describe('simulador de falta/substituição', () => {
  test('lista as aulas do professor no dia, agrupadas por horário', () => {
    const registros = [
      aula('7B', 'MAT JORDAN', 'SALA A', { horario: '1°' }),
      aula('6A', 'MAT JORDAN', 'SALA A', { horario: '4°' }),
      aula('8C', 'CIE KÊNIA', 'SALA B', { horario: '4°' }),
      aula('6A', 'MAT JORDAN', 'SALA A', { dia: 'quarta-feira', horario: '3°' }),
    ];
    const simulacao = simularFalta({
      registros,
      professores: PROFESSORES,
      professor: 'MAT JORDAN',
      dia: 'terça-feira',
      config: DEFAULT_ESCOLA_CONFIG,
    });
    expect(simulacao.totalAulas).toBe(2);
    expect(simulacao.horarios.map((h) => h.horario)).toEqual(['1°', '4°']);
    expect(simulacao.horarios[0].aulas[0].turma).toBe('7B');
    expect(simulacao.horarios[0].aulas[0].materia).toBe('MAT');
    expect(simulacao.horarios[0].aulas[0].sala).toBe('SALA A');
    expect(simulacao.horarios[0].faixa).toBe('07:00–07:50');
    expect(simulacao.diaLabel).toBe('Terça');
  });

  test('livres são quem não tem ocupação naquele horário (nem o ausente)', () => {
    const registros = [
      aula('6A', 'MAT JORDAN', 'SALA A'),
      aula('7B', 'CIE KÊNIA', 'SALA B'),
      aula('8C', 'PORT ANA', 'SALA C'),
    ];
    const simulacao = simularFalta({
      registros,
      professores: PROFESSORES,
      professor: 'MAT JORDAN',
      dia: 'terça-feira',
      config: DEFAULT_ESCOLA_CONFIG,
    });
    const livres = simulacao.horarios[0].livres.map((l) => l.professor);
    expect(livres).not.toContain('MAT JORDAN');
    expect(livres).not.toContain('CIE KÊNIA');
    expect(livres).not.toContain('PORT ANA');
    expect(livres.sort()).toEqual(['EF MÁRCIO', 'GEO LUCIANA', 'HIST MEL']);
  });

  test('bloco fixo ocupa o professor citado (GC/MU/IC/pré-médio)', () => {
    const registros = [
      aula('6A', 'MAT JORDAN', 'SALA A'),
      aula('8C', 'GC KÊNIA, ALEX E LUIZ', 'SALA B', {
        tipo: 'especial',
        textoOriginal: 'GC KÊNIA, ALEX E LUIZ (SALA B)',
      }),
      aula('9E', 'PRÉ-MÉDIO MEL', '', {
        tipo: 'especial',
        textoOriginal: 'PRÉ-MÉDIO MEL',
      }),
    ];
    const simulacao = simularFalta({
      registros,
      professores: PROFESSORES,
      professor: 'MAT JORDAN',
      dia: 'terça-feira',
      config: DEFAULT_ESCOLA_CONFIG,
    });
    const livres = simulacao.horarios[0].livres.map((l) => l.professor);
    expect(livres).not.toContain('CIE KÊNIA');
    expect(livres).not.toContain('HIST MEL');
    expect(livres).toContain('PORT ANA');
  });

  test('bloco coletivo não ocupa ninguém (vivência/conexão/clube)', () => {
    const registros = [
      aula('6A', 'MAT JORDAN', 'SALA A'),
      aula('7B', 'VIVÊNCIA - TURMA 1', '', {
        tipo: 'especial',
        textoOriginal: 'VIVÊNCIA - TURMA 1',
      }),
      aula('8C', 'CONEXÃO', '', {
        tipo: 'especial',
        textoOriginal: 'CONEXÃO',
      }),
      aula('9E', 'CLUBE ESPORTIVO', 'QUADRA', {
        tipo: 'especial',
        textoOriginal: 'CLUBE ESPORTIVO (QUADRA)',
      }),
    ];
    const simulacao = simularFalta({
      registros,
      professores: PROFESSORES,
      professor: 'MAT JORDAN',
      dia: 'terça-feira',
      config: DEFAULT_ESCOLA_CONFIG,
    });
    // Só o ausente sai da lista; todos os demais estão livres no 4°.
    expect(simulacao.horarios[0].livres.length).toBe(PROFESSORES.length - 1);
  });

  test('aula do ausente em bloco fixo também entra para cobrir', () => {
    const registros = [
      aula('8C', 'CIE KÊNIA', 'SALA B', { horario: '6°' }),
      aula('8C', 'GC KÊNIA, ALEX E LUIZ', 'SALA B', {
        horario: '7°',
        tipo: 'especial',
        textoOriginal: 'GC KÊNIA, ALEX E LUIZ (SALA B)',
      }),
      aula('9G', 'PRÉ-MÉDIO KÊNIA', '', {
        horario: '8°',
        tipo: 'especial',
        textoOriginal: 'PRÉ-MÉDIO KÊNIA',
      }),
    ];
    const simulacao = simularFalta({
      registros,
      professores: PROFESSORES,
      professor: 'CIE KÊNIA',
      dia: 'terça-feira',
      config: DEFAULT_ESCOLA_CONFIG,
    });
    expect(simulacao.totalAulas).toBe(3);
    expect(simulacao.horarios.map((h) => h.horario)).toEqual(['6°', '7°', '8°']);
    expect(simulacao.horarios[0].aulas[0].blocoFixo).toBe(false);
    expect(simulacao.horarios[1].aulas[0].blocoFixo).toBe(true);
    expect(simulacao.horarios[1].aulas[0].materia).toBe('GC');
    expect(simulacao.horarios[2].aulas[0].blocoFixo).toBe(true);
  });

  test('dia sem aula do professor: nada para cobrir', () => {
    const registros = [
      aula('6A', 'MAT JORDAN', 'SALA A', { dia: 'segunda-feira' }),
      aula('7B', 'CIE KÊNIA', 'SALA B'),
    ];
    const simulacao = simularFalta({
      registros,
      professores: PROFESSORES,
      professor: 'MAT JORDAN',
      dia: 'terça-feira',
      config: DEFAULT_ESCOLA_CONFIG,
    });
    expect(simulacao.totalAulas).toBe(0);
    expect(simulacao.horarios).toEqual([]);
    expect(simulacao.cobremTodas).toEqual([]);
  });

  test('sugestão ordena janela primeiro e sinaliza quem já tem aula no dia', () => {
    const registros = [
      // Ausente no 4°.
      aula('6A', 'MAT JORDAN', 'SALA A', { horario: '4°' }),
      // KÊNIA tem aula no 3° e no 5°: o 4° é janela dela.
      aula('7B', 'CIE KÊNIA', 'SALA B', { horario: '3°' }),
      aula('8C', 'CIE KÊNIA', 'SALA B', { horario: '5°' }),
      // ANA só tem aula no 1° (tem aula no dia, mas longe do 4°).
      aula('9E', 'PORT ANA', 'SALA C', { horario: '1°' }),
      // MEL, LUCIANA e MÁRCIO sem aula no dia.
    ];
    const simulacao = simularFalta({
      registros,
      professores: PROFESSORES,
      professor: 'MAT JORDAN',
      dia: 'terça-feira',
      config: DEFAULT_ESCOLA_CONFIG,
    });
    const livres = simulacao.horarios[0].livres;
    expect(livres[0].professor).toBe('CIE KÊNIA');
    expect(livres[0].janela).toBe(true);
    expect(livres[0].aulasNoDia).toBe(2);
    const ana = livres.find((l) => l.professor === 'PORT ANA');
    expect(ana?.temAulaNoDia).toBe(true);
    expect(ana?.janela).toBe(false);
    expect(livres.indexOf(ana!)).toBeLessThan(
      livres.findIndex((l) => l.professor === 'HIST MEL')
    );
    const mel = livres.find((l) => l.professor === 'HIST MEL');
    expect(mel?.temAulaNoDia).toBe(false);
    expect(mel?.aulasNoDia).toBe(0);
  });

  test('cobremTodas aponta quem está livre em todos os horários', () => {
    const registros = [
      aula('7B', 'MAT JORDAN', 'SALA A', { horario: '1°' }),
      aula('6A', 'MAT JORDAN', 'SALA A', { horario: '4°' }),
      aula('8C', 'CIE KÊNIA', 'SALA B', { horario: '1°' }),
      aula('8C', 'PORT ANA', 'SALA C', { horario: '4°' }),
    ];
    const simulacao = simularFalta({
      registros,
      professores: PROFESSORES,
      professor: 'MAT JORDAN',
      dia: 'terça-feira',
      config: DEFAULT_ESCOLA_CONFIG,
    });
    const todas = simulacao.cobremTodas.map((l) => l.professor).sort();
    expect(todas).toEqual(['EF MÁRCIO', 'GEO LUCIANA', 'HIST MEL']);
  });

  test('identidade é o nome, sem a sigla da matéria', () => {
    expect(nomeProfessorNorm('MAT JORDAN')).toBe('JORDAN');
    expect(nomeProfessorNorm('CIE KÊNIA')).toBe('KENIA');
    expect(nomeProfessorNorm('JORDAN')).toBe('JORDAN');
    // Rótulo coletivo que aparece na grade não é professor candidato.
    expect(nomeProfessorNorm('CULTURA HIP-HOP')).toBe('');
    // Mesmo professor com duas siglas não vira candidato de si mesmo.
    const registros = [
      aula('6A', 'MAT JORDAN', 'SALA A'),
      aula('7B', 'CIE KÊNIA', 'SALA B'),
    ];
    const simulacao = simularFalta({
      registros,
      professores: [...PROFESSORES, 'CIE JORDAN'],
      professor: 'MAT JORDAN',
      dia: 'terça-feira',
      config: DEFAULT_ESCOLA_CONFIG,
    });
    expect(
      simulacao.horarios[0].livres.map((l) => l.professor)
    ).not.toContain('CIE JORDAN');
  });

  test('simular não altera registros nem a lista de professores', () => {
    const registros = [
      aula('6A', 'MAT JORDAN', 'SALA A'),
      aula('7B', 'CIE KÊNIA', 'SALA B'),
    ];
    const copia = JSON.parse(JSON.stringify(registros));
    const professores = [...PROFESSORES];
    simularFalta({
      registros,
      professores,
      professor: 'MAT JORDAN',
      dia: 'terça-feira',
      config: DEFAULT_ESCOLA_CONFIG,
    });
    expect(registros).toEqual(copia);
    expect(professores).toEqual(PROFESSORES);
  });

  test('dados reais da EMPMC: MAT JORDAN na terça tem 2 aulas para cobrir', () => {
    const registros = getDefaultRegistros();
    const professores = aggregateDados(registros, DEFAULT_ESCOLA_CONFIG).professores;
    const simulacao = simularFalta({
      registros,
      professores,
      professor: 'MAT JORDAN',
      dia: 'terça-feira',
      config: DEFAULT_ESCOLA_CONFIG,
    });
    expect(simulacao.totalAulas).toBe(2);
    expect(
      simulacao.horarios.map((h) => [h.horario, h.aulas.map((a) => a.turma)])
    ).toEqual([
      ['1°', ['7B']],
      ['4°', ['6A']],
    ]);
    // No 1° da terça quem está ocupado não pode aparecer como livre.
    const livres1 = simulacao.horarios[0].livres.map((l) => l.professor);
    expect(livres1).not.toContain('EF MÁRCIO');
    expect(livres1).not.toContain('GEO MÁRIO');
    expect(livres1).not.toContain('CIE MIRIAM');
    expect(livres1.length).toBeGreaterThan(0);
    expect(livres1).not.toContain('CULTURA HIP-HOP');
    // Sugestão do 1°: mesma matéria (MAT) e já com aula no dia.
    expect(simulacao.horarios[0].livres[0].professor).toBe('MAT TATIANA');
    expect(simulacao.horarios[0].livres[0].mesmaMateria).toBe(true);
    // KÊNIA não tem aula no 1°/4° da terça (só 6°, 8° e 9°): cobre as duas.
    expect(simulacao.cobremTodas.map((l) => l.professor)).toContain('CIE KÊNIA');
  });
});
