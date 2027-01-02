import { describe, expect, test } from 'bun:test';
import { getDefaultRegistros } from '../src/data/defaultSchedule';
import { EscolaConfig, RegistroAula } from '../src/types/schedule';
import { DEFAULT_ESCOLA_CONFIG } from '../src/utils/escolaConfig';
import { montarGradeProfessor } from '../src/utils/gradeProfessor';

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

function celula(
  grade: ReturnType<typeof montarGradeProfessor>,
  diaLabel: string,
  horario: string
) {
  const linha = grade.linhas.find((l) => l.horario === horario);
  return linha?.celulas.find((c) => c.diaLabel === diaLabel);
}

describe('grade semanal por professor', () => {
  test('matriz dias × horários com turma, matéria e sala', () => {
    const registros = [
      aula('7B', 'MAT JORDAN', 'SALA A', { horario: '1°' }),
      aula('6A', 'MAT JORDAN', 'SALA A', { horario: '4°' }),
      aula('8C', 'CIE KÊNIA', 'SALA B', { horario: '4°' }),
      aula('6A', 'MAT JORDAN', 'SALA A', { dia: 'quarta-feira', horario: '3°' }),
    ];
    const grade = montarGradeProfessor({
      registros,
      professor: 'MAT JORDAN',
      config: DEFAULT_ESCOLA_CONFIG,
    });
    expect(grade.dias.map((d) => d.diaLabel)).toEqual([
      'Segunda',
      'Terça',
      'Quarta',
      'Quinta',
      'Sexta',
    ]);
    expect(grade.horarios.map((h) => h.horario)).toEqual([
      '1°', '2°', '3°', '4°', '5°', '6°', '7°', '8°', '9°',
    ]);
    expect(grade.linhas[0].faixa).toBe('07:00–07:50');

    const terca1 = celula(grade, 'Terça', '1°');
    expect(terca1?.estado).toBe('aula');
    expect(terca1?.aulas[0].turma).toBe('7B');
    expect(terca1?.aulas[0].materia).toBe('MAT');
    expect(terca1?.aulas[0].sala).toBe('SALA A');
    expect(terca1?.aulas[0].blocoFixo).toBe(false);
    // Aula de outra professora não entra.
    expect(celula(grade, 'Terça', '4°')?.aulas.map((a) => a.turma)).toEqual(['6A']);
    expect(celula(grade, 'Quarta', '3°')?.estado).toBe('aula');
    expect(celula(grade, 'Segunda', '1°')?.estado).toBe('livre');
  });

  test('carga total e por dia, dias trabalhados e livres', () => {
    const registros = [
      aula('7B', 'MAT JORDAN', 'SALA A', { horario: '1°' }),
      aula('6A', 'MAT JORDAN', 'SALA A', { horario: '4°' }),
      aula('6A', 'MAT JORDAN', 'SALA A', { dia: 'quarta-feira', horario: '3°' }),
      aula('7B', 'MAT JORDAN', 'SALA A', { dia: 'quarta-feira', horario: '5°' }),
    ];
    const grade = montarGradeProfessor({
      registros,
      professor: 'MAT JORDAN',
      config: DEFAULT_ESCOLA_CONFIG,
    });
    expect(grade.totalAulas).toBe(4);
    expect(grade.aulasRegulares).toBe(4);
    expect(grade.blocosFixos).toBe(0);
    expect(grade.totalHorariosOcupados).toBe(4);
    expect(grade.diasTrabalhados).toEqual(['Terça', 'Quarta']);
    expect(grade.diasLivres).toEqual(['Segunda', 'Quinta', 'Sexta']);
    expect(
      grade.resumoPorDia.map((r) => [r.diaLabel, r.carga, r.trabalha])
    ).toEqual([
      ['Segunda', 0, false],
      ['Terça', 2, true],
      ['Quarta', 2, true],
      ['Quinta', 0, false],
      ['Sexta', 0, false],
    ]);
    const terca = grade.resumoPorDia.find((r) => r.diaLabel === 'Terça');
    expect(terca?.primeiroHorario).toBe('1°');
    expect(terca?.ultimoHorario).toBe('4°');
  });

  test('janela é o horário vazio entre a primeira e a última aula do dia', () => {
    const registros = [
      aula('7B', 'MAT JORDAN', 'SALA A', { horario: '1°' }),
      aula('6A', 'MAT JORDAN', 'SALA A', { horario: '4°' }),
      // Quarta com aulas vizinhas: sem janela.
      aula('6A', 'MAT JORDAN', 'SALA A', { dia: 'quarta-feira', horario: '3°' }),
      aula('7B', 'MAT JORDAN', 'SALA A', { dia: 'quarta-feira', horario: '4°' }),
    ];
    const grade = montarGradeProfessor({
      registros,
      professor: 'MAT JORDAN',
      config: DEFAULT_ESCOLA_CONFIG,
    });
    expect(celula(grade, 'Terça', '2°')?.estado).toBe('janela');
    expect(celula(grade, 'Terça', '3°')?.estado).toBe('janela');
    // Antes da primeira e depois da última é livre, não janela.
    expect(celula(grade, 'Terça', '5°')?.estado).toBe('livre');
    expect(celula(grade, 'Quarta', '2°')?.estado).toBe('livre');
    expect(celula(grade, 'Quarta', '5°')?.estado).toBe('livre');
    expect(grade.totalJanelas).toBe(2);
    expect(
      grade.resumoPorDia.find((r) => r.diaLabel === 'Terça')?.janelas
    ).toEqual(['2°', '3°']);
    expect(
      grade.resumoPorDia.find((r) => r.diaLabel === 'Quarta')?.janelas
    ).toEqual([]);
  });

  test('bloco fixo com professor citado entra na grade e na carga', () => {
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
      aula('8D', 'IC - KÊNIA, BRUNA E EDUARDO', 'SALA B', {
        dia: 'quinta-feira',
        horario: '8°',
        tipo: 'especial',
        textoOriginal: 'IC - KÊNIA, BRUNA E EDUARDO (SALA B)',
      }),
    ];
    const grade = montarGradeProfessor({
      registros,
      professor: 'CIE KÊNIA',
      config: DEFAULT_ESCOLA_CONFIG,
    });
    expect(grade.totalAulas).toBe(4);
    expect(grade.aulasRegulares).toBe(1);
    expect(grade.blocosFixos).toBe(3);
    expect(celula(grade, 'Terça', '6°')?.aulas[0].blocoFixo).toBe(false);
    const gc = celula(grade, 'Terça', '7°')?.aulas[0];
    expect(gc?.blocoFixo).toBe(true);
    expect(gc?.materia).toBe('GC');
    expect(gc?.turma).toBe('8C');
    expect(gc?.sala).toBe('SALA B');
    const preMedio = celula(grade, 'Terça', '8°')?.aulas[0];
    expect(preMedio?.blocoFixo).toBe(true);
    expect(preMedio?.materia).toBe('PRÉ-MÉDIO');
    expect(celula(grade, 'Quinta', '8°')?.aulas[0].materia).toBe('IC');
    expect(grade.diasTrabalhados).toEqual(['Terça', 'Quinta']);
  });

  test('bloco coletivo não ocupa ninguém e fica fora da grade', () => {
    const registros = [
      aula('6A', 'MAT JORDAN', 'SALA A', { horario: '1°' }),
      aula('7B', 'VIVÊNCIA - TURMA 1', '', {
        horario: '2°',
        tipo: 'especial',
        textoOriginal: 'VIVÊNCIA - TURMA 1',
      }),
      aula('8C', 'CONEXÃO', '', {
        horario: '3°',
        tipo: 'especial',
        textoOriginal: 'CONEXÃO',
      }),
      aula('9E', 'CLUBE ESPORTIVO', 'QUADRA', {
        horario: '4°',
        tipo: 'especial',
        textoOriginal: 'CLUBE ESPORTIVO (QUADRA)',
      }),
      aula('6A', 'MAT JORDAN', 'SALA A', { horario: '5°' }),
    ];
    const grade = montarGradeProfessor({
      registros,
      professor: 'MAT JORDAN',
      config: DEFAULT_ESCOLA_CONFIG,
    });
    expect(grade.totalAulas).toBe(2);
    // Coletivos entre duas aulas dele contam como janela (ele está livre).
    expect(celula(grade, 'Terça', '2°')?.estado).toBe('janela');
    expect(celula(grade, 'Terça', '3°')?.estado).toBe('janela');
    expect(celula(grade, 'Terça', '4°')?.estado).toBe('janela');
  });

  test('professor sem aula: carga zero, nenhum dia trabalhado, sem janela', () => {
    const registros = [
      aula('6A', 'MAT JORDAN', 'SALA A', { dia: 'segunda-feira' }),
      aula('7B', 'CIE KÊNIA', 'SALA B'),
    ];
    const grade = montarGradeProfessor({
      registros,
      professor: 'HIST MEL',
      config: DEFAULT_ESCOLA_CONFIG,
    });
    expect(grade.totalAulas).toBe(0);
    expect(grade.aulasRegulares).toBe(0);
    expect(grade.blocosFixos).toBe(0);
    expect(grade.diasTrabalhados).toEqual([]);
    expect(grade.diasLivres).toEqual([
      'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta',
    ]);
    expect(grade.totalJanelas).toBe(0);
    expect(
      grade.linhas.every((linha) =>
        linha.celulas.every((c) => c.estado === 'livre' && c.aulas.length === 0)
      )
    ).toBe(true);
    expect(grade.resumoPorDia.every((r) => r.carga === 0 && !r.trabalha)).toBe(true);
  });

  test('identidade é o nome sem a sigla; choque no horário lista as turmas', () => {
    const registros = [
      aula('6A', 'MAT JORDAN', 'SALA A'),
      aula('7B', 'CIE JORDAN', 'SALA B'),
    ];
    const grade = montarGradeProfessor({
      registros,
      professor: 'MAT JORDAN',
      config: DEFAULT_ESCOLA_CONFIG,
    });
    const choque = celula(grade, 'Terça', '4°');
    expect(choque?.aulas.map((a) => a.turma)).toEqual(['6A', '7B']);
    expect(choque?.aulas.map((a) => a.materia)).toEqual(['MAT', 'CIE']);
    // Carga conta os dois registros; horário ocupado é um só.
    expect(grade.totalAulas).toBe(2);
    expect(grade.totalHorariosOcupados).toBe(1);
  });

  test('multi-escola: dias e horários vêm da config da escola ativa', () => {
    const configOutraEscola: EscolaConfig = {
      nomeEscola: 'Outra Escola',
      anoLetivo: 2027,
      turmas: [{ id: 't1', nome: '1A' }],
      dias: [
        { id: 'd1', nome: 'segunda-feira', label: 'Seg', diaNum: 1 },
        { id: 'd2', nome: 'quarta-feira', label: 'Qua', diaNum: 3 },
        { id: 'd3', nome: 'sábado', label: 'Sáb', diaNum: 6 },
      ],
      horarios: [
        { id: 'h1', rotulo: '1ª', inicio: '08:00', fim: '08:45' },
        { id: 'h2', rotulo: '2ª', inicio: '08:45', fim: '09:30' },
      ],
    };
    const registros = [
      aula('1A', 'MAT JORDAN', 'SALA 1', {
        dia: 'sábado',
        horario: '2ª',
      }),
    ];
    const grade = montarGradeProfessor({
      registros,
      professor: 'MAT JORDAN',
      config: configOutraEscola,
    });
    expect(grade.dias.map((d) => d.diaLabel)).toEqual(['Seg', 'Qua', 'Sáb']);
    expect(grade.horarios).toEqual([
      { horario: '1ª', faixa: '08:00–08:45' },
      { horario: '2ª', faixa: '08:45–09:30' },
    ]);
    expect(grade.diasTrabalhados).toEqual(['Sáb']);
    expect(celula(grade, 'Sáb', '2ª')?.aulas[0].turma).toBe('1A');
  });

  test('montar a grade não altera os registros', () => {
    const registros = [
      aula('6A', 'MAT JORDAN', 'SALA A'),
      aula('7B', 'CIE KÊNIA', 'SALA B'),
    ];
    const copia = JSON.parse(JSON.stringify(registros));
    montarGradeProfessor({
      registros,
      professor: 'MAT JORDAN',
      config: DEFAULT_ESCOLA_CONFIG,
    });
    expect(registros).toEqual(copia);
  });

  test('dados reais da EMPMC: CIE KÊNIA tem 15 aulas, seg–qui, 1 janela', () => {
    const grade = montarGradeProfessor({
      registros: getDefaultRegistros(),
      professor: 'CIE KÊNIA',
      config: DEFAULT_ESCOLA_CONFIG,
    });
    expect(grade.totalAulas).toBe(15);
    expect(grade.aulasRegulares).toBe(9);
    expect(grade.blocosFixos).toBe(6);
    expect(grade.diasTrabalhados).toEqual([
      'Segunda', 'Terça', 'Quarta', 'Quinta',
    ]);
    expect(grade.diasLivres).toEqual(['Sexta']);
    expect(
      grade.resumoPorDia.map((r) => [r.diaLabel, r.carga])
    ).toEqual([
      ['Segunda', 4],
      ['Terça', 3],
      ['Quarta', 4],
      ['Quinta', 4],
      ['Sexta', 0],
    ]);
    // Terça: 6° 6A, 7° janela, 8° 8C, 9° 7B.
    expect(celula(grade, 'Terça', '6°')?.aulas[0].turma).toBe('6A');
    expect(celula(grade, 'Terça', '7°')?.estado).toBe('janela');
    expect(celula(grade, 'Terça', '8°')?.aulas[0].turma).toBe('8C');
    expect(celula(grade, 'Terça', '9°')?.aulas[0].turma).toBe('7B');
    expect(grade.totalJanelas).toBe(1);
    // Quarta à tarde é bloco fixo: GC no 6°/7° (8C) e pré-médio no 8°/9° (9G).
    expect(celula(grade, 'Quarta', '6°')?.aulas[0].materia).toBe('GC');
    expect(celula(grade, 'Quarta', '6°')?.aulas[0].blocoFixo).toBe(true);
    expect(celula(grade, 'Quarta', '8°')?.aulas[0].materia).toBe('PRÉ-MÉDIO');
    expect(celula(grade, 'Quarta', '8°')?.aulas[0].turma).toBe('9G');
    // Segunda 6°: CIE na 8C, Sala Beyoncé.
    const segunda6 = celula(grade, 'Segunda', '6°')?.aulas[0];
    expect(segunda6?.turma).toBe('8C');
    expect(segunda6?.materia).toBe('CIE');
    expect(segunda6?.sala).toBe('SALA BEYONCÉ');
  });

  test('dados reais da EMPMC: MAT JORDAN tem 10 aulas e 5 janelas', () => {
    const grade = montarGradeProfessor({
      registros: getDefaultRegistros(),
      professor: 'MAT JORDAN',
      config: DEFAULT_ESCOLA_CONFIG,
    });
    expect(grade.totalAulas).toBe(10);
    expect(grade.blocosFixos).toBe(0);
    expect(grade.diasTrabalhados).toEqual([
      'Terça', 'Quarta', 'Quinta', 'Sexta',
    ]);
    expect(grade.diasLivres).toEqual(['Segunda']);
    expect(
      grade.resumoPorDia.map((r) => [r.diaLabel, r.carga, r.janelas])
    ).toEqual([
      ['Segunda', 0, []],
      ['Terça', 2, ['2°', '3°']],
      ['Quarta', 2, ['4°']],
      ['Quinta', 3, ['2°', '3°']],
      ['Sexta', 3, []],
    ]);
    expect(grade.totalJanelas).toBe(5);
  });
});
