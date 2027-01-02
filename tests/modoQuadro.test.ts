import { describe, expect, test } from 'bun:test';
import { DEFAULT_FERIADOS, getDefaultRegistros } from '../src/data/defaultSchedule';
import { DEFAULT_ESCOLA_CONFIG } from '../src/utils/escolaConfig';
import {
  gradeDoDiaQuadro,
  montarQuadroDoDia,
  parseSimulacaoQuadro,
  proximoDiaLetivo,
} from '../src/utils/modoQuadro';

const config = DEFAULT_ESCOLA_CONFIG;
const feriados = DEFAULT_FERIADOS;
// 11/02/2027 é quinta-feira e o início do ano letivo (marco, tem aula).
const quinta = (hora: number, minuto = 0, segundo = 0) =>
  new Date(2027, 1, 11, hora, minuto, segundo);

describe('modo quadro — dia letivo e horário atual/próximo', () => {
  test('durante a aula: atual, próximo e minutos restantes', () => {
    const q = montarQuadroDoDia(config, feriados, quinta(7, 20));
    expect(q.letivo).toBe(true);
    expect(q.diaNome).toBe('quinta-feira');
    expect(q.fase).toBe('em-aula');
    expect(q.horarioAtual?.rotulo).toBe('1°');
    expect(q.horarioAtual?.minutosRestantes).toBe(30);
    expect(q.proximoHorario?.rotulo).toBe('2°');
    expect(q.avisoHoje).toContain('Início do ano letivo');
    expect(q.slots.find((s) => s.rotulo === '1°')?.estado).toBe('atual');
    expect(q.slots.find((s) => s.rotulo === '2°')?.estado).toBe('proximo');
    expect(q.slots.find((s) => s.rotulo === '9°')?.estado).toBe('futuro');
  });

  test('na virada exata do horário, a aula nova já é a atual', () => {
    const q = montarQuadroDoDia(config, feriados, quinta(7, 50));
    expect(q.horarioAtual?.rotulo).toBe('2°');
    expect(q.slots.find((s) => s.rotulo === '1°')?.estado).toBe('passado');
  });

  test('antes da primeira aula: próximo é o 1° horário', () => {
    const q = montarQuadroDoDia(config, feriados, quinta(6, 30));
    expect(q.fase).toBe('antes');
    expect(q.horarioAtual).toBeNull();
    expect(q.proximoHorario?.rotulo).toBe('1°');
    expect(q.proximoHorario?.minutosParaInicio).toBe(30);
  });

  test('no intervalo da manhã e no almoço, próximo é a aula seguinte', () => {
    const intervalo = montarQuadroDoDia(config, feriados, quinta(9, 40));
    expect(intervalo.fase).toBe('intervalo');
    expect(intervalo.horarioAtual).toBeNull();
    expect(intervalo.proximoHorario?.rotulo).toBe('4°');
    expect(intervalo.proximoHorario?.minutosParaInicio).toBe(10);

    const almoco = montarQuadroDoDia(config, feriados, quinta(12, 0));
    expect(almoco.fase).toBe('intervalo');
    expect(almoco.proximoHorario?.rotulo).toBe('6°');
    expect(almoco.proximoHorario?.minutosParaInicio).toBe(60);
  });

  test('última aula: atual sem próximo no dia', () => {
    const q = montarQuadroDoDia(config, feriados, quinta(16, 0));
    expect(q.horarioAtual?.rotulo).toBe('9°');
    expect(q.proximoHorario).toBeNull();
    expect(q.proximoDiaLetivo).toBeNull();
  });

  test('após o fim das aulas: encerrado e aponta o próximo dia letivo', () => {
    // Quinta 11/02 depois das 16:40 → sexta 12/02.
    const q = montarQuadroDoDia(config, feriados, quinta(17, 0));
    expect(q.letivo).toBe(true);
    expect(q.fase).toBe('encerrado');
    expect(q.horarioAtual).toBeNull();
    expect(q.proximoHorario).toBeNull();
    expect(q.proximoDiaLetivo?.dataBR).toBe('12/02/2027');
    expect(q.proximoDiaLetivo?.diaLabel).toBe('Sexta');
  });

  test('sexta após as aulas pula o fim de semana', () => {
    const q = montarQuadroDoDia(
      config,
      feriados,
      new Date(2027, 1, 12, 17, 0)
    );
    expect(q.proximoDiaLetivo?.dataBR).toBe('15/02/2027');
    expect(q.proximoDiaLetivo?.diaLabel).toBe('Segunda');
  });
});

describe('modo quadro — fim de semana, feriado e recesso', () => {
  test('sábado: sem aula e próximo dia letivo pula recesso de seg–qua', () => {
    // Sábado 06/02/2027; 08–10/02 é recesso, então o próximo dia letivo
    // é quinta 11/02 (início do ano letivo).
    const q = montarQuadroDoDia(
      config,
      feriados,
      new Date(2027, 1, 6, 10, 0)
    );
    expect(q.letivo).toBe(false);
    expect(q.motivoSemAula).toBe('fim-de-semana');
    expect(q.horarioAtual).toBeNull();
    expect(q.proximoDiaLetivo?.dataBR).toBe('11/02/2027');
    expect(q.proximoDiaLetivo?.diaNome).toBe('quinta-feira');
    expect(q.proximoDiaLetivo?.aviso).toContain('Início do ano letivo');
  });

  test('recesso em dia de semana: motivo e próximo dia letivo', () => {
    // Quinta 25/03/2027 é recesso escolar e 26/03 é Sexta-Feira Santa;
    // com o fim de semana, o próximo dia letivo é segunda 29/03.
    const q = montarQuadroDoDia(
      config,
      feriados,
      new Date(2027, 2, 25, 8, 0)
    );
    expect(q.letivo).toBe(false);
    expect(q.motivoSemAula).toBe('recesso');
    expect(q.descricaoSemAula).toContain('Recesso');
    expect(q.proximoDiaLetivo?.dataBR).toBe('29/03/2027');
  });

  test('férias coletivas: próximo dia letivo só depois do recesso', () => {
    // Segunda 04/01/2027 (férias) → recesso até 10/02 → 11/02.
    const q = montarQuadroDoDia(
      config,
      feriados,
      new Date(2027, 0, 4, 8, 0)
    );
    expect(q.letivo).toBe(false);
    expect(q.motivoSemAula).toBe('recesso');
    expect(q.proximoDiaLetivo?.dataBR).toBe('11/02/2027');
  });

  test('feriado cadastrado sem tipo cancela aula; marco não cancela', () => {
    const comFeriado = [
      ...feriados,
      { id: 'x', dataBR: '12/02/2027', descricao: 'Feriado municipal' },
    ];
    const q = montarQuadroDoDia(
      config,
      comFeriado,
      new Date(2027, 1, 12, 8, 0)
    );
    expect(q.letivo).toBe(false);
    expect(q.motivoSemAula).toBe('feriado');
    expect(q.proximoDiaLetivo?.dataBR).toBe('15/02/2027');

    // 11/02 é marco (início do ano letivo): tem aula normalmente.
    expect(montarQuadroDoDia(config, feriados, quinta(8)).letivo).toBe(true);
  });

  test('extensão condicional do recesso não cancela aula', () => {
    // Segunda 12/07/2027 é extensão condicional: dia letivo no quadro.
    const q = montarQuadroDoDia(
      config,
      feriados,
      new Date(2027, 6, 12, 8, 0)
    );
    expect(q.letivo).toBe(true);
    expect(q.avisoHoje).toContain('Extensão do recesso');
  });

  test('proximoDiaLetivo sem dias configurados retorna null', () => {
    const semDias = { ...config, dias: [] };
    expect(proximoDiaLetivo(semDias, feriados, quinta(8))).toBeNull();
    const q = montarQuadroDoDia(semDias, feriados, quinta(8));
    expect(q.letivo).toBe(false);
    expect(q.proximoDiaLetivo).toBeNull();
  });
});

describe('modo quadro — grade do dia (EMPMC de exemplo)', () => {
  test('quinta-feira: turmas × horários com KÊNIA no lugar certo', () => {
    const registros = getDefaultRegistros();
    const { turmas, linhas } = gradeDoDiaQuadro(
      config,
      registros,
      'quinta-feira'
    );
    expect(turmas).toEqual(['6A', '7B', '8C', '8D', '9E', '9F', '9G']);
    expect(linhas).toHaveLength(9);
    // 6° horário da quinta, turma 6A: CIE KÊNIA (SALA BEYONCÉ).
    const linha6 = linhas.find((l) => l.slot.rotulo === '6°');
    const celula6A = linha6?.celulas[0] || [];
    expect(celula6A).toHaveLength(1);
    expect(celula6A[0].professor).toContain('KÊNIA');
    expect(celula6A[0].salaRef).toContain('BEYONCÉ');
    // Nenhuma grafia errada do nome na grade inteira.
    const todos = registros.map((r) => r.professor).join(' ');
    expect(todos).toContain('KÊNIA');
    expect(todos).not.toContain('KÊNCIA');
  });

  test('dia sem registros: células vazias, sem quebrar', () => {
    const { linhas } = gradeDoDiaQuadro(config, [], 'Segunda-feira');
    expect(linhas).toHaveLength(9);
    expect(linhas.every((l) => l.celulas.every((c) => c.length === 0))).toBe(
      true
    );
  });
});

describe('modo quadro — simulação por URL', () => {
  test('parseia instante válido e rejeita o resto', () => {
    const d = parseSimulacaoQuadro('?tab=quadro&simular=2027-02-11T07:20');
    expect(d?.getFullYear()).toBe(2027);
    expect(d?.getHours()).toBe(7);
    expect(d?.getMinutes()).toBe(20);
    expect(parseSimulacaoQuadro('?tab=quadro')).toBeNull();
    expect(parseSimulacaoQuadro('?simular=amanhã')).toBeNull();
    expect(parseSimulacaoQuadro('')).toBeNull();
  });
});
