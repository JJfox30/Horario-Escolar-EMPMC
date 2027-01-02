import { describe, expect, test } from 'bun:test';
import {
  adicionarCompromisso,
  atualizarCompromisso,
  avisosChoqueCompromisso,
  compromissosDoDia,
  compromissosQuadro,
  etiquetasDoDia,
  horarioCompacto,
  mesVizinho,
  montarMesCalendario,
  removerCompromisso,
  resumoAcessivelDia,
  sanitizeCompromissos,
  validarCompromisso,
} from '../src/utils/compromissos';
import {
  buildBackupPayload,
  createEscolaSalva,
  duplicateEscola,
  parseBackupEscolas,
  sanitizeEscolaSalva,
} from '../src/utils/escolasStore';
import { cloneEscolaConfig, DEFAULT_ESCOLA_CONFIG } from '../src/utils/escolaConfig';
import { CompromissoItem, RegistroAula } from '../src/types/schedule';

const reuniao: CompromissoItem = {
  id: 'c-1',
  titulo: 'Reunião pedagógica',
  tipo: 'reuniao',
  dataBR: '11/02/2027', // quinta-feira
  inicio: '14:00',
  fim: '15:30',
};

describe('compromissos: saneamento e migração', () => {
  test('backup antigo sem o campo entra sem compromissos', () => {
    expect(sanitizeCompromissos(undefined)).toEqual([]);
    const escola = sanitizeEscolaSalva({
      config: cloneEscolaConfig(DEFAULT_ESCOLA_CONFIG),
      registros: [],
      emails: [],
      feriados: [],
      controle: {},
      dispatchConfig: {},
    });
    expect(escola.compromissos).toEqual([]);
  });

  test('descarta item sem título ou com data inválida e limpa horários', () => {
    const limpos = sanitizeCompromissos([
      reuniao,
      { id: 'x', titulo: '', tipo: 'reuniao', dataBR: '11/02/2027' },
      { id: 'y', titulo: 'Data ruim', tipo: 'evento', dataBR: '31/02/2027' },
      {
        id: 'z',
        titulo: '  Conselho  ',
        tipo: 'conselho',
        dataBR: '12/02/2027',
        inicio: '25:00',
        fim: '10:00',
      },
      {
        id: 'w',
        titulo: 'Fim antes do início',
        tipo: 'outro',
        dataBR: '12/02/2027',
        inicio: '15:00',
        fim: '14:00',
      },
      { id: 'c-1', titulo: 'Id repetido', tipo: 'entrega', dataBR: '13/02/2027' },
    ]);
    expect(limpos.map((c) => c.titulo)).toEqual([
      'Reunião pedagógica',
      'Conselho',
      'Fim antes do início',
      'Id repetido',
    ]);
    // Horário inválido vira dia inteiro; fim inválido é descartado.
    expect(limpos[1].inicio).toBeUndefined();
    expect(limpos[1].fim).toBeUndefined();
    expect(limpos[2].inicio).toBe('15:00');
    expect(limpos[2].fim).toBeUndefined();
    // Ids únicos mesmo com repetição na origem.
    expect(new Set(limpos.map((c) => c.id)).size).toBe(limpos.length);
  });

  test('validação do formulário', () => {
    expect(validarCompromisso({ titulo: '', tipo: 'reuniao', dataBR: '11/02/2027' })).toContain('título');
    expect(validarCompromisso({ titulo: 'X', tipo: 'reuniao', dataBR: '' })).toContain('data');
    expect(
      validarCompromisso({ titulo: 'X', tipo: 'reuniao', dataBR: '11/02/2027', fim: '10:00' })
    ).toContain('início');
    expect(
      validarCompromisso({
        titulo: 'X',
        tipo: 'reuniao',
        dataBR: '11/02/2027',
        inicio: '10:00',
        fim: '10:00',
      })
    ).toContain('depois');
    expect(validarCompromisso(reuniao)).toBeNull();
  });
});

describe('compromissos: CRUD', () => {
  test('adicionar, atualizar e remover, sempre ordenado', () => {
    let lista = adicionarCompromisso([], {
      titulo: 'Avaliação de matemática',
      tipo: 'avaliacao',
      dataBR: '12/02/2027',
      turma: '6A',
    });
    lista = adicionarCompromisso(lista, { ...reuniao, id: undefined });
    expect(lista.map((c) => c.titulo)).toEqual([
      'Reunião pedagógica',
      'Avaliação de matemática',
    ]);
    const idReuniao = lista[0].id;
    lista = atualizarCompromisso(lista, idReuniao, {
      ...reuniao,
      titulo: 'Reunião de pais',
      dataBR: '15/02/2027',
    });
    expect(lista.map((c) => c.titulo)).toEqual([
      'Avaliação de matemática',
      'Reunião de pais',
    ]);
    lista = removerCompromisso(lista, idReuniao);
    expect(lista).toHaveLength(1);
    expect(compromissosDoDia(lista, '12/02/2027')).toHaveLength(1);
    expect(compromissosDoDia(lista, '11/02/2027')).toHaveLength(0);
  });
});

describe('calendário mensal', () => {
  test('fevereiro de 2027: semanas dom–sáb, hoje e itens no dia certo', () => {
    const mes = montarMesCalendario(
      2027,
      1,
      [
        { id: 'f1', dataBR: '09/02/2027', descricao: 'Carnaval', tipo: 'recesso' },
        { id: 'f2', dataBR: '11/02/2027', descricao: 'Início do ano letivo', tipo: 'marco' },
      ],
      [reuniao],
      new Date(2027, 1, 11)
    );
    expect(mes.titulo).toContain('fevereiro');
    expect(mes.semanas.every((s) => s.length === 7)).toBe(true);
    // 01/02/2027 é segunda: a grade começa no domingo 31/01.
    expect(mes.semanas[0][0].dataBR).toBe('31/01/2027');
    expect(mes.semanas[0][0].mesAtual).toBe(false);
    expect(mes.semanas[0][1].dataBR).toBe('01/02/2027');
    const celulas = mes.semanas.flat();
    const dia11 = celulas.find((c) => c.dataBR === '11/02/2027');
    expect(dia11?.hoje).toBe(true);
    expect(dia11?.feriados.map((f) => f.descricao)).toEqual(['Início do ano letivo']);
    expect(dia11?.compromissos.map((c) => c.titulo)).toEqual(['Reunião pedagógica']);
    const dia9 = celulas.find((c) => c.dataBR === '09/02/2027');
    expect(dia9?.feriados[0].tipo).toBe('recesso');
    // Última célula completa a semana (28/02/2027 é domingo).
    expect(celulas[celulas.length - 1].dataBR).toBe('06/03/2027');
  });

  test('mês que começa no domingo e virada de ano', () => {
    // 01/08/2027 é domingo: sem dias do mês anterior.
    const agosto = montarMesCalendario(2027, 7, [], [], new Date(2027, 7, 1));
    expect(agosto.semanas[0][0].dataBR).toBe('01/08/2027');
    expect(mesVizinho(2027, 11, 1)).toEqual({ ano: 2028, mes: 0 });
    expect(mesVizinho(2027, 0, -1)).toEqual({ ano: 2026, mes: 11 });
  });
});

describe('etiquetas do dia no calendário mensal', () => {
  const carnaval = {
    id: 'f1',
    dataBR: '11/02/2027',
    descricao: 'Recesso de Carnaval',
    tipo: 'recesso' as const,
  };
  const marco = {
    id: 'f2',
    dataBR: '11/02/2027',
    descricao: 'Início do ano letivo',
    tipo: 'marco' as const,
  };
  const conselho: CompromissoItem = {
    id: 'c-2',
    titulo: 'Conselho de classe do 1º trimestre',
    tipo: 'conselho',
    dataBR: '11/02/2027',
  };
  const avaliacao: CompromissoItem = {
    id: 'c-3',
    titulo: 'Avaliação de matemática',
    tipo: 'avaliacao',
    dataBR: '11/02/2027',
    inicio: '07:30',
    turma: '6A',
    professor: 'CIE KÊNIA',
  };

  test('ordenação: data discreta no topo, compromissos por horário, demais datas depois', () => {
    const { visiveis, restantes, total } = etiquetasDoDia(
      [carnaval, marco],
      [reuniao, avaliacao, conselho],
      10
    );
    expect(total).toBe(5);
    expect(restantes).toBe(0);
    expect(visiveis.map((e) => e.titulo)).toEqual([
      'Recesso de Carnaval',
      'Conselho de classe do 1º trimestre', // dia inteiro primeiro
      'Avaliação de matemática', // 07:30
      'Reunião pedagógica', // 14:00
      'Início do ano letivo', // segunda data, depois dos compromissos
    ]);
    expect(visiveis[0].origem).toBe('data');
    expect(visiveis[0].tipoData).toBe('recesso');
    expect(visiveis[1].horario).toBeUndefined();
    expect(visiveis[3].horario).toBe('14:00');
    expect(visiveis[3].tipoCompromisso).toBe('reuniao');
  });

  test('corte: 3 no computador, 2 no celular, resto vira "+N mais"', () => {
    const feriados = [carnaval];
    const compromissos = [reuniao, avaliacao, conselho];
    const desktop = etiquetasDoDia(feriados, compromissos, 3);
    expect(desktop.visiveis).toHaveLength(3);
    expect(desktop.restantes).toBe(1);
    const celular = etiquetasDoDia(feriados, compromissos, 2);
    expect(celular.visiveis.map((e) => e.titulo)).toEqual([
      'Recesso de Carnaval',
      'Conselho de classe do 1º trimestre',
    ]);
    expect(celular.restantes).toBe(2);
    // Sem limite informado, o padrão é 3.
    expect(etiquetasDoDia(feriados, compromissos).visiveis).toHaveLength(3);
  });

  test('dia vazio, só compromisso e título completo para tooltip', () => {
    expect(etiquetasDoDia([], [])).toEqual({
      visiveis: [],
      restantes: 0,
      total: 0,
    });
    const { visiveis } = etiquetasDoDia([], [avaliacao]);
    expect(visiveis[0].tituloCompleto).toBe(
      'Avaliação: Avaliação de matemática (07:30 · Turma 6A · CIE KÊNIA)'
    );
    expect(visiveis[0].tituloCompleto).not.toContain('KÊNCIA');
    const data = etiquetasDoDia([{ ...carnaval, tipo: undefined }], []);
    expect(data.visiveis[0].tipoData).toBe('feriado');
    expect(data.visiveis[0].tituloCompleto).toBe(
      'Feriado: Recesso de Carnaval'
    );
  });

  test('horário compacto do celular', () => {
    expect(horarioCompacto('14:00')).toBe('14h');
    expect(horarioCompacto('14:30')).toBe('14h30');
    expect(horarioCompacto('07:05')).toBe('7h05');
    expect(horarioCompacto('')).toBe('');
  });

  test('resumo acessível lista tudo, sem o corte visual', () => {
    expect(resumoAcessivelDia('11/02/2027', [], [])).toBe(
      '11/02/2027, sem feriado ou compromisso. Abrir janela do dia'
    );
    expect(
      resumoAcessivelDia('11/02/2027', [carnaval], [reuniao, conselho])
    ).toBe(
      '11/02/2027: recesso: Recesso de Carnaval; ' +
        'Conselho de classe do 1º trimestre (conselho de classe, dia inteiro); ' +
        '14:00 Reunião pedagógica (reunião). Abrir janela do dia'
    );
  });
});

describe('aviso de choque com aula', () => {
  const config = cloneEscolaConfig(DEFAULT_ESCOLA_CONFIG);
  // Quinta-feira na config padrão; 1° horário 07:00–07:50 (conferido abaixo).
  const registros: RegistroAula[] = [
    {
      dia: config.dias.find((d) => d.diaNum === 4)?.nome || 'Quinta-feira',
      horario: config.horarios[0].rotulo,
      turma: '6A',
      professor: 'CIE KÊNIA',
      salaRef: '',
      tipo: 'regular',
    },
  ];
  const inicioAula = config.horarios[0].inicio;

  test('bate com aula da turma e do professor no horário', () => {
    const avisos = avisosChoqueCompromisso(
      {
        titulo: 'Avaliação',
        tipo: 'avaliacao',
        dataBR: '11/02/2027',
        inicio: inicioAula,
        turma: '6A',
        professor: 'KÊNIA',
      },
      config,
      registros
    );
    expect(avisos).toHaveLength(2);
    expect(avisos[0]).toContain('6A');
    expect(avisos[1]).toContain('KÊNIA');
    expect(avisos[1]).not.toContain('KÊNCIA');
  });

  test('sem choque fora do horário, em outro dia ou sem turma/professor', () => {
    expect(
      avisosChoqueCompromisso(
        { ...reuniao, turma: '6A', professor: 'CIE KÊNIA' },
        config,
        registros
      )
    ).toEqual([]);
    expect(
      avisosChoqueCompromisso(
        { titulo: 'X', tipo: 'evento', dataBR: '12/02/2027', turma: '6A' },
        config,
        registros
      )
    ).toEqual([]);
    expect(avisosChoqueCompromisso(reuniao, config, registros)).toEqual([]);
  });

  test('dia inteiro bate com qualquer aula do dia', () => {
    const avisos = avisosChoqueCompromisso(
      { titulo: 'Conselho', tipo: 'conselho', dataBR: '11/02/2027', turma: '6A' },
      config,
      registros
    );
    expect(avisos).toHaveLength(1);
  });
});

describe('compromissos no Modo Quadro e no backup', () => {
  test('hoje e próximo compromisso', () => {
    const lista: CompromissoItem[] = [
      { id: 'a', titulo: 'Passado', tipo: 'evento', dataBR: '10/02/2027' },
      reuniao,
      { id: 'b', titulo: 'Conselho', tipo: 'conselho', dataBR: '15/02/2027', inicio: '08:00' },
      { id: 'c', titulo: 'Entrega', tipo: 'entrega', dataBR: '20/02/2027' },
    ];
    const quadro = compromissosQuadro(lista, new Date(2027, 1, 11, 7, 20));
    expect(quadro.hoje.map((c) => c.titulo)).toEqual(['Reunião pedagógica']);
    expect(quadro.proximo?.titulo).toBe('Conselho');
    const vazio = compromissosQuadro([], new Date(2027, 1, 11));
    expect(vazio.hoje).toEqual([]);
    expect(vazio.proximo).toBeNull();
  });

  test('backup JSON leva e traz compromissos; duplicar também', () => {
    const escola = createEscolaSalva({
      config: cloneEscolaConfig(DEFAULT_ESCOLA_CONFIG),
      registros: [],
      emails: [],
      feriados: [],
      compromissos: [reuniao],
      controle: {},
      dispatchConfig: {
        dataInicio: '2027-02-11',
        dataFim: '2027-12-21',
        pularJaEnviados: true,
      },
    });
    const payload = buildBackupPayload(escola);
    expect(payload.compromissos).toHaveLength(1);
    const importadas = parseBackupEscolas(JSON.parse(JSON.stringify(payload)));
    expect(importadas[0].compromissos.map((c) => c.titulo)).toEqual([
      'Reunião pedagógica',
    ]);
    expect(duplicateEscola(escola).compromissos).toHaveLength(1);
    // Backup antigo, sem compromissos em lugar nenhum.
    const antigo = parseBackupEscolas({
      registros: [],
      feriados: [],
      emails: [],
      controle: {},
      dispatchConfig: {},
      escolaConfig: cloneEscolaConfig(DEFAULT_ESCOLA_CONFIG),
    });
    expect(antigo[0].compromissos).toEqual([]);
  });
});
