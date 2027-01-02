import { describe, expect, test } from 'bun:test';
import { getDefaultRegistros } from '../src/data/defaultSchedule';
import { DEFAULT_ESCOLA_CONFIG } from '../src/utils/escolaConfig';
import {
  buildBackupPayload,
  createDefaultEscolaSalva,
  createEscolaSalva,
  duplicateEscola,
  loadEscolasState,
  parseBackupEscolas,
  replaceEscolaAtiva,
  saveEscolasState,
  StorageLike,
} from '../src/utils/escolasStore';
import {
  construirModeloGerador,
  gerarHorario,
  validarGeracao,
} from '../src/utils/geradorHorario';
import {
  alternarDiaIndisponivel,
  alternarSlotIndisponivel,
  conflitosFixosComIndisponibilidade,
  definirEvitarUltimoHorario,
  estaIndisponivel,
  limparIndisponibilidadeProfessor,
  mapaIndisponibilidadesSolver,
  preferenciasEvitarUltimoHorario,
  renomearProfessorIndisponibilidade,
  sanitizeIndisponibilidades,
} from '../src/utils/indisponibilidade';

const config = DEFAULT_ESCOLA_CONFIG;

function memoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

describe('indisponibilidade — lógica', () => {
  test('marcar/desmarcar horário e dia inteiro, identidade sem sigla (KÊNIA)', () => {
    let lista = alternarSlotIndisponivel(
      [],
      'CIE KÊNIA',
      'sexta-feira',
      '1°'
    );
    expect(lista).toEqual([
      { professor: 'CIE KÊNIA', slots: ['sexta-feira|1°'] },
    ]);
    // Mesma pessoa pelo nome sem sigla.
    expect(estaIndisponivel(lista, 'KÊNIA', 'sexta-feira', '1°')).toBe(true);
    expect(estaIndisponivel(lista, 'CIE KÊNIA', 'sexta-feira', '2°')).toBe(
      false
    );

    lista = alternarSlotIndisponivel(lista, 'KÊNIA', 'sexta-feira', '1°');
    expect(lista).toEqual([]);

    lista = alternarDiaIndisponivel(lista, 'MAT JORDAN', config, 'Segunda-feira');
    expect(lista[0].slots).toHaveLength(config.horarios.length);
    lista = alternarDiaIndisponivel(lista, 'MAT JORDAN', config, 'Segunda-feira');
    expect(lista).toEqual([]);
  });

  test('preferência suave e limpar professor', () => {
    let lista = definirEvitarUltimoHorario([], 'MAT JORDAN', true);
    expect(lista).toEqual([
      { professor: 'MAT JORDAN', slots: [], evitarUltimoHorario: true },
    ]);
    expect(preferenciasEvitarUltimoHorario(lista)).toEqual({ JORDAN: true });
    lista = definirEvitarUltimoHorario(lista, 'MAT JORDAN', false);
    expect(lista).toEqual([]);

    lista = alternarSlotIndisponivel(lista, 'CIE KÊNIA', 'sexta-feira', '1°');
    lista = limparIndisponibilidadeProfessor(lista, 'KÊNIA');
    expect(lista).toEqual([]);
  });

  test('sanitize funde duplicados e descarta dia/horário fora da config', () => {
    const lista = sanitizeIndisponibilidades(
      [
        { professor: 'CIE KÊNIA', slots: ['sexta-feira|1°', 'sexta-feira|1°'] },
        {
          professor: 'KÊNIA',
          slots: ['SEXTA-FEIRA|2°', 'domingo|1°', 'sexta-feira|99°', 'lixo'],
          evitarUltimoHorario: true,
        },
        { professor: '', slots: ['sexta-feira|1°'] },
        { professor: 'MAT JORDAN', slots: [] },
      ],
      config
    );
    expect(lista).toEqual([
      {
        professor: 'CIE KÊNIA',
        slots: ['sexta-feira|1°', 'sexta-feira|2°'],
        evitarUltimoHorario: true,
      },
    ]);
    expect(sanitizeIndisponibilidades(undefined, config)).toEqual([]);
    expect(sanitizeIndisponibilidades('lixo', config)).toEqual([]);
  });

  test('renomear professor leva a marcação junto (fundindo no destino)', () => {
    const lista = renomearProfessorIndisponibilidade(
      [
        { professor: 'MAT JORDAN', slots: ['Segunda-feira|1°'] },
        { professor: 'MAT JORDAN FILHO', slots: ['Segunda-feira|2°'] },
      ],
      'MAT JORDAN',
      'MAT JORDAN FILHO'
    );
    expect(lista).toHaveLength(1);
    expect(lista[0].professor).toBe('MAT JORDAN FILHO');
    expect(lista[0].slots.sort()).toEqual([
      'Segunda-feira|1°',
      'Segunda-feira|2°',
    ]);
  });

  test('mapa do solver usa professor normalizado e índice do slot', () => {
    const mapa = mapaIndisponibilidadesSolver(config, [
      { professor: 'CIE KÊNIA', slots: ['quarta-feira|6°', 'domingo|1°'] },
    ]);
    // quarta é o 3º dia (índice 2), 6° é o índice 5, 9 horários/dia.
    expect(mapa).toEqual({ KENIA: { [2 * 9 + 5]: true } });
  });

  test('bloco fixo citando professor indisponível é sinalizado (KÊNIA qua 6°)', () => {
    const conflitos = conflitosFixosComIndisponibilidade(
      getDefaultRegistros(),
      [{ professor: 'CIE KÊNIA', slots: ['quarta-feira|6°'] }]
    );
    expect(conflitos).toHaveLength(1);
    expect(conflitos[0].turma).toBe('8C');
    expect(conflitos[0].texto).toContain('GC KÊNIA');
    // Horário sem bloco fixo dela não gera sinalização.
    expect(
      conflitosFixosComIndisponibilidade(getDefaultRegistros(), [
        { professor: 'CIE KÊNIA', slots: ['sexta-feira|1°'] },
      ])
    ).toEqual([]);
  });
});

describe('indisponibilidade — persistência, duplicar e backup', () => {
  const marcacao = [
    {
      professor: 'CIE KÊNIA',
      slots: ['sexta-feira|1°', 'sexta-feira|2°'],
      evitarUltimoHorario: true,
    },
    { professor: 'MAT JORDAN', slots: ['Segunda-feira|1°'] },
  ];

  test('persiste por escola no armazenamento e recarrega igual', () => {
    const storage = memoryStorage();
    let state = loadEscolasState(storage, () => ({
      ...createDefaultEscolaSalva(),
      indisponibilidades: marcacao,
    }));
    saveEscolasState(storage, state);
    state = loadEscolasState(storage, () => {
      throw new Error('não deveria migrar de novo');
    });
    expect(state.escolas[0].indisponibilidades).toEqual(marcacao);

    // Editar a ativa via replaceEscolaAtiva também preserva.
    const editada = replaceEscolaAtiva(state, {
      ...state.escolas[0],
      indisponibilidades: [],
    });
    expect(editada.escolas[0].indisponibilidades).toEqual([]);
  });

  test('duplicar escola preserva as marcações, independente da original', () => {
    const original = createEscolaSalva({
      ...createDefaultEscolaSalva(),
      indisponibilidades: marcacao,
    });
    const copia = duplicateEscola(original);
    expect(copia.indisponibilidades).toEqual(marcacao);
    copia.indisponibilidades[0].slots.push('sexta-feira|3°');
    expect(original.indisponibilidades[0].slots).toHaveLength(2);
  });

  test('backup JSON export/import preserva; backup antigo entra sem marcação', () => {
    const escola = createEscolaSalva({
      ...createDefaultEscolaSalva(),
      indisponibilidades: marcacao,
    });
    const payload = buildBackupPayload(escola);
    expect(payload.indisponibilidades).toEqual(marcacao);
    expect(payload.escola.indisponibilidades).toEqual(marcacao);

    const importadas = parseBackupEscolas(
      JSON.parse(JSON.stringify(payload))
    );
    expect(importadas).toHaveLength(1);
    expect(importadas[0].indisponibilidades).toEqual(marcacao);
    expect(importadas[0].id).not.toBe(escola.id);

    // Campo só no nível de cima do backup também é aproveitado.
    const semCampoNaEscola = JSON.parse(JSON.stringify(payload));
    delete semCampoNaEscola.escola.indisponibilidades;
    expect(
      parseBackupEscolas(semCampoNaEscola)[0].indisponibilidades
    ).toEqual(marcacao);

    // Backup antigo de escola única, sem o campo: entra vazio, sem quebrar.
    const antigo = {
      escolaConfig: payload.escolaConfig,
      registros: payload.registros,
      emails: payload.emails,
      feriados: payload.feriados,
      controle: {},
      dispatchConfig: payload.dispatchConfig,
    };
    expect(parseBackupEscolas(antigo)[0].indisponibilidades).toEqual([]);
  });
});

describe('indisponibilidade — gerador (EMPMC real)', () => {
  test('sem indisponibilidade mantém 175/175 e zero conflito', () => {
    const modelo = construirModeloGerador(config, getDefaultRegistros());
    const resultado = gerarHorario(modelo, { seed: 2027, tempoSuaveMs: 200 });
    expect(resultado.alocadas).toBe(175);
    expect(resultado.totalAulas).toBe(175);
    expect(resultado.custoDuro).toBe(0);
    expect(resultado.conflitosFixos).toEqual([]);
    expect(resultado.motivosInviabilidade).toEqual([]);
    expect(validarGeracao(modelo, resultado)).toEqual([]);
  });

  test('restrição dura respeitada: JORDAN fora da segunda, ainda 175/175 zero', () => {
    const modelo = construirModeloGerador(config, getDefaultRegistros());
    const lista = [
      {
        professor: 'MAT JORDAN',
        slots: config.horarios.map((h) => `Segunda-feira|${h.rotulo}`),
      },
    ];
    const opcoes = {
      seed: 2027,
      tempoSuaveMs: 200,
      indisponibilidades: mapaIndisponibilidadesSolver(config, lista),
    };
    const resultado = gerarHorario(modelo, opcoes);
    expect(resultado.alocadas).toBe(175);
    expect(resultado.custoDuro).toBe(0);
    expect(
      resultado.registros.filter(
        (r) => r.professor === 'MAT JORDAN' && r.dia === 'Segunda-feira'
      )
    ).toEqual([]);
    expect(validarGeracao(modelo, resultado, opcoes)).toEqual([]);
  });

  test('bloco fixo em horário indisponível: sinaliza, não move, bloqueia validação', () => {
    const registros = getDefaultRegistros();
    const modelo = construirModeloGerador(config, registros);
    const lista = [{ professor: 'CIE KÊNIA', slots: ['quarta-feira|6°'] }];
    const opcoes = {
      seed: 2027,
      tempoSuaveMs: 0,
      indisponibilidades: mapaIndisponibilidadesSolver(config, lista),
    };
    const resultado = gerarHorario(modelo, opcoes);
    // Aulas regulares zeram; o bloco fixo continua exatamente onde estava.
    expect(resultado.alocadas).toBe(175);
    expect(resultado.custoDuro).toBe(0);
    expect(resultado.conflitosFixos).toHaveLength(1);
    expect(resultado.conflitosFixos[0].professor).toBe('KÊNIA');
    expect(resultado.conflitosFixos[0].texto).toContain('GC KÊNIA');
    expect(resultado.motivosInviabilidade.join(' ')).toContain('Bloco fixo');
    expect(
      resultado.registros.some(
        (r) =>
          r.turma === '8C' &&
          r.dia === 'quarta-feira' &&
          r.horario === '6°' &&
          (r.textoOriginal || '').includes('GC KÊNIA')
      )
    ).toBe(true);
    const erros = validarGeracao(modelo, resultado, opcoes);
    expect(erros.some((e) => e.includes('Bloco fixo'))).toBe(true);
  });

  test('inviável: relatório claro de capacidade e motivo por conflito', () => {
    const modelo = construirModeloGerador(config, getDefaultRegistros());
    const lista = [
      {
        professor: 'MAT JORDAN',
        slots: config.dias.flatMap((d) =>
          config.horarios.map((h) => `${d.nome}|${h.rotulo}`)
        ),
      },
    ];
    const resultado = gerarHorario(modelo, {
      seed: 2027,
      tempoSuaveMs: 0,
      tempoLimiteMs: 1500,
      indisponibilidades: mapaIndisponibilidadesSolver(config, lista),
    });
    expect(resultado.custoDuro).toBeGreaterThan(0);
    expect(resultado.conflitosRestantes.length).toBeGreaterThan(0);
    expect(
      resultado.conflitosRestantes.every((c) =>
        c.motivo.includes('indisponível')
      )
    ).toBe(true);
    const motivos = resultado.motivosInviabilidade.join('\n');
    expect(motivos).toContain('JORDAN tem 10 aulas regulares');
    expect(motivos).toContain('só 0 horários disponíveis');
    expect(motivos).toContain('impossível zerar');
  });

  test('preferência suave: JORDAN sai do último horário sem quebrar restrição', () => {
    const modelo = construirModeloGerador(config, getDefaultRegistros());
    const semPreferencia = gerarHorario(modelo, {
      seed: 2027,
      tempoSuaveMs: 800,
    });
    const jordanUltimoSem = semPreferencia.registros.filter(
      (r) => r.professor === 'MAT JORDAN' && r.horario === '9°'
    ).length;

    const comPreferencia = gerarHorario(modelo, {
      seed: 2027,
      tempoSuaveMs: 800,
      evitarUltimoHorario: preferenciasEvitarUltimoHorario([
        { professor: 'MAT JORDAN', slots: [], evitarUltimoHorario: true },
      ]),
    });
    expect(comPreferencia.custoDuro).toBe(0);
    expect(comPreferencia.alocadas).toBe(175);
    expect(comPreferencia.ultimosHorariosEvitaveis).toBe(0);
    expect(
      comPreferencia.registros.filter(
        (r) => r.professor === 'MAT JORDAN' && r.horario === '9°'
      )
    ).toEqual([]);
    expect(jordanUltimoSem).toBeGreaterThanOrEqual(0);
  });
});
