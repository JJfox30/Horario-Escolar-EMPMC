import { describe, expect, test } from 'bun:test';
import { getDefaultRegistros } from '../src/data/defaultSchedule';
import { DEFAULT_ESCOLA_CONFIG } from '../src/utils/escolaConfig';
import {
  construirModeloGerador,
  detectarChoquesSala,
  gerarHorario,
  validarGeracao,
} from '../src/utils/geradorHorario';
import { RegistroAula } from '../src/types/schedule';

describe('gerador automático', () => {
  test('dados reais da EMPMC: 175 aulas, zero conflito duro, 4 choques de sala atuais', () => {
    const registros = getDefaultRegistros();
    const modelo = construirModeloGerador(DEFAULT_ESCOLA_CONFIG, registros);
    const totalCarga = modelo.itens.reduce((s, it) => s + it.quantidade, 0);
    expect(totalCarga).toBe(175);

    const choques = detectarChoquesSala(registros);
    expect(choques.length).toBe(4);

    const resultado = gerarHorario(modelo, { seed: 2027, tempoSuaveMs: 200 });
    expect(resultado.totalAulas).toBe(175);
    expect(resultado.alocadas).toBe(175);
    expect(resultado.naoAlocadas).toEqual([]);
    expect(resultado.custoDuro).toBe(0);
    expect(resultado.conflitosRestantes).toEqual([]);
    expect(validarGeracao(modelo, resultado)).toEqual([]);
    // prévia sem choque de sala e com os blocos fixos preservados
    expect(detectarChoquesSala(resultado.registros)).toEqual([]);
    expect(resultado.registros.length).toBe(registros.length);
  });

  test('outras sementes também zeram os conflitos na EMPMC', () => {
    const modelo = construirModeloGerador(
      DEFAULT_ESCOLA_CONFIG,
      getDefaultRegistros()
    );
    for (const seed of [1, 7, 42]) {
      const resultado = gerarHorario(modelo, { seed, tempoSuaveMs: 0 });
      expect(resultado.alocadas).toBe(175);
      expect(resultado.custoDuro).toBe(0);
      expect(validarGeracao(modelo, resultado)).toEqual([]);
    }
  });

  test('choque de sala é sinalizado com dia, horário, sala e turmas', () => {
    const registros: RegistroAula[] = [
      {
        dia: 'Segunda-feira',
        horario: '1°',
        turma: '6A',
        professor: 'MAT JORDAN',
        salaRef: 'SALA X',
        tipo: 'regular',
      },
      {
        dia: 'Segunda-feira',
        horario: '1°',
        turma: '7B',
        professor: 'CIE KÊNIA',
        salaRef: 'SALA X',
        tipo: 'regular',
      },
      {
        dia: 'Segunda-feira',
        horario: '2°',
        turma: '6A',
        professor: 'MAT JORDAN',
        salaRef: 'SALA X',
        tipo: 'regular',
      },
    ];
    const choques = detectarChoquesSala(registros);
    expect(choques.length).toBe(1);
    expect(choques[0].dia).toBe('Segunda-feira');
    expect(choques[0].horario).toBe('1°');
    expect(choques[0].sala).toBe('SALA X');
    expect(choques[0].turmas).toEqual(['6A', '7B']);
  });

  test('carga maior que os horários livres é relatada, não descartada', () => {
    const config = {
      ...DEFAULT_ESCOLA_CONFIG,
      turmas: [{ id: 'turma-6a', nome: '6A' }],
      dias: [DEFAULT_ESCOLA_CONFIG.dias[0]],
      horarios: DEFAULT_ESCOLA_CONFIG.horarios.slice(0, 2),
    };
    const registros: RegistroAula[] = [
      {
        dia: 'Segunda-feira',
        horario: '1°',
        turma: '6A',
        professor: 'MAT JORDAN',
        salaRef: '',
        tipo: 'regular',
      },
      {
        dia: 'Segunda-feira',
        horario: '2°',
        turma: '6A',
        professor: 'MAT JORDAN',
        salaRef: '',
        tipo: 'regular',
      },
    ];
    const modelo = construirModeloGerador(config, registros);
    const resultado = gerarHorario(modelo, {
      seed: 3,
      tempoSuaveMs: 0,
      quantidades: { 0: 5 },
      geminadas: { 0: 0 },
    });
    expect(resultado.totalAulas).toBe(5);
    expect(resultado.alocadas).toBe(2);
    expect(resultado.naoAlocadas.length).toBe(3);
  });
});
