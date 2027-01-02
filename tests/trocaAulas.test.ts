import { describe, expect, test } from 'bun:test';
import { getDefaultRegistros } from '../src/data/defaultSchedule';
import { RegistroAula } from '../src/types/schedule';
import {
  analisarTroca,
  aplicarTroca,
  registroDaCelula,
} from '../src/utils/trocaAulas';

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

describe('troca assistida de aulas', () => {
  test('troca simples entre turmas preserva os dados das duas aulas', () => {
    const registros = [
      aula('6A', 'MAT JORDAN', 'SALA A', { textoOriginal: 'MAT JORDAN (SALA A)' }),
      aula('7B', 'CIE KÊNIA', 'SALA B', { horario: '5°' }),
      aula('8C', 'HIST MEL', 'SALA C'),
    ];
    const resultado = aplicarTroca(
      registros,
      { dia: 'terça-feira', horario: '4°', turma: '6A' },
      { dia: 'terça-feira', horario: '5°', turma: '7B' }
    );
    const destino = registroDaCelula(resultado, {
      dia: 'terça-feira',
      horario: '5°',
      turma: '7B',
    });
    const origem = registroDaCelula(resultado, {
      dia: 'terça-feira',
      horario: '4°',
      turma: '6A',
    });
    expect(destino?.professor).toBe('MAT JORDAN');
    expect(destino?.salaRef).toBe('SALA A');
    expect(destino?.textoOriginal).toBe('MAT JORDAN (SALA A)');
    expect(origem?.professor).toBe('CIE KÊNIA');
    expect(origem?.salaRef).toBe('SALA B');
    // Aula não envolvida fica intacta e a lista original não muda.
    expect(resultado[2]).toBe(registros[2]);
    expect(registros[0].turma).toBe('6A');
    expect(registros[1].horario).toBe('5°');
  });

  test('troca dentro da mesma turma entre horários', () => {
    const registros = [
      aula('6A', 'MAT JORDAN', 'SALA A'),
      aula('6A', 'PORT ANA', 'SALA A', { horario: '5°' }),
    ];
    const resultado = aplicarTroca(
      registros,
      { dia: 'terça-feira', horario: '4°', turma: '6A' },
      { dia: 'terça-feira', horario: '5°', turma: '6A' }
    );
    expect(
      registroDaCelula(resultado, {
        dia: 'terça-feira',
        horario: '4°',
        turma: '6A',
      })?.professor
    ).toBe('PORT ANA');
    expect(
      registroDaCelula(resultado, {
        dia: 'terça-feira',
        horario: '5°',
        turma: '6A',
      })?.professor
    ).toBe('MAT JORDAN');
  });

  test('mover para célula vazia deixa a origem livre', () => {
    const registros = [aula('6A', 'MAT JORDAN', 'SALA A')];
    const analise = analisarTroca(
      registros,
      { dia: 'terça-feira', horario: '4°', turma: '6A' },
      { dia: 'quarta-feira', horario: '2°', turma: '6A' }
    );
    expect(analise.tipo).toBe('mover');
    expect(analise.registroDestino).toBeUndefined();
    expect(
      registroDaCelula(analise.registrosResultantes, {
        dia: 'terça-feira',
        horario: '4°',
        turma: '6A',
      })
    ).toBeUndefined();
    expect(
      registroDaCelula(analise.registrosResultantes, {
        dia: 'quarta-feira',
        horario: '2°',
        turma: '6A',
      })?.professor
    ).toBe('MAT JORDAN');
    expect(analise.registrosResultantes.length).toBe(1);
  });

  test('troca que cria conflito de professor é sinalizada na prévia', () => {
    const registros = [
      aula('6A', 'MAT JORDAN', 'SALA A'),
      aula('7B', 'CIE KÊNIA', 'SALA B'),
      aula('8C', 'HIST MEL', 'SALA C', { horario: '5°' }),
      aula('9D', 'CIE JORDAN', 'SALA D', { horario: '5°' }),
    ];
    // Mover MAT JORDAN (6A 4°) para a célula da 8C no 5° coloca Jordan
    // em duas turmas no 5° (8C e 9D).
    const analise = analisarTroca(
      registros,
      { dia: 'terça-feira', horario: '4°', turma: '6A' },
      { dia: 'terça-feira', horario: '5°', turma: '8C' }
    );
    expect(analise.conflitosAntes).toEqual([]);
    expect(analise.conflitosNovos.length).toBe(1);
    expect(analise.conflitosNovos[0].tipo).toBe('professor');
    expect(analise.conflitosNovos[0].recurso).toBe('Prof. Jordan');
    expect(analise.conflitosResolvidos).toEqual([]);
  });

  test('troca que resolve choque de sala é sinalizada na prévia', () => {
    const registros = [
      aula('6A', 'MAT JORDAN', 'SALA CLEMENTINA DE JESUS'),
      aula('7B', 'EF MÁRCIO', 'SALA CLEMENTINA DE JESUS'),
      aula('7B', 'PORT ANA', 'SALA B', { horario: '5°' }),
    ];
    // Trocar a aula da 7B no 4° com a da própria 7B no 5° desfaz o choque.
    const analise = analisarTroca(
      registros,
      { dia: 'terça-feira', horario: '4°', turma: '7B' },
      { dia: 'terça-feira', horario: '5°', turma: '7B' }
    );
    expect(analise.conflitosAntes.length).toBe(1);
    expect(analise.conflitosResolvidos.length).toBe(1);
    expect(analise.conflitosResolvidos[0].tipo).toBe('sala');
    expect(analise.conflitosNovos).toEqual([]);
    expect(analise.conflitosDepois).toEqual([]);
  });

  test('cancelar (só analisar) não altera a grade; mesma célula é no-op', () => {
    const registros = [
      aula('6A', 'MAT JORDAN', 'SALA A'),
      aula('7B', 'CIE KÊNIA', 'SALA B'),
    ];
    const copia = JSON.parse(JSON.stringify(registros));
    analisarTroca(
      registros,
      { dia: 'terça-feira', horario: '4°', turma: '6A' },
      { dia: 'terça-feira', horario: '4°', turma: '7B' }
    );
    expect(registros).toEqual(copia);
    expect(
      aplicarTroca(
        registros,
        { dia: 'terça-feira', horario: '4°', turma: '6A' },
        { dia: 'terça-feira', horario: '4°', turma: '6A' }
      )
    ).toBe(registros);
    // Origem vazia também não muda nada.
    expect(
      aplicarTroca(
        registros,
        { dia: 'terça-feira', horario: '6°', turma: '6A' },
        { dia: 'terça-feira', horario: '4°', turma: '7B' }
      )
    ).toBe(registros);
  });

  test('bloco fixo/coletivo é sinalizado na prévia', () => {
    const registros = [
      aula('6A', 'VIVÊNCIA', '', {
        tipo: 'especial',
        textoOriginal: 'VIVÊNCIA',
      }),
      aula('7B', 'MAT JORDAN', 'SALA A'),
    ];
    const analise = analisarTroca(
      registros,
      { dia: 'terça-feira', horario: '4°', turma: '6A' },
      { dia: 'terça-feira', horario: '4°', turma: '7B' }
    );
    expect(analise.origemFixo).toBe(true);
    expect(analise.destinoFixo).toBe(false);
  });

  test('dados reais da EMPMC: prévia enxerga os 4 choques atuais', () => {
    const registros = getDefaultRegistros();
    const analise = analisarTroca(
      registros,
      { dia: 'terça-feira', horario: '4°', turma: '6A' },
      { dia: 'terça-feira', horario: '4°', turma: '7B' }
    );
    expect(analise.registroOrigem?.professor).toContain('JORDAN');
    expect(analise.conflitosAntes.length).toBe(4);
    expect(analise.registrosResultantes.length).toBe(registros.length);
  });
});
