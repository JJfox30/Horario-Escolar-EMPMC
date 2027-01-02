import { describe, expect, test } from 'bun:test';
import { DEFAULT_EMAILS, getDefaultRegistros } from '../src/data/defaultSchedule';
import { CargaAlvoEntry, EscolaConfig, RegistroAula } from '../src/types/schedule';
import {
  atualizarEntradaCargaAlvo,
  gerarAPartirCargaAlvo,
  importarCargaAtual,
  professorDerivadoDaMateria,
  professoresDaMateria,
  removerEntradaCargaAlvo,
  renomearMateriaCargaAlvo,
  renomearProfessorCargaAlvo,
  resumoCargaAlvo,
  rotuloCargaAlvo,
  sanitizeCargaAlvo,
  validarCargaAlvo,
} from '../src/utils/cargaAlvo';
import { DEFAULT_ESCOLA_CONFIG } from '../src/utils/escolaConfig';
import {
  buildBackupPayload,
  createEscolaSalva,
  duplicateEscola,
  loadEscolasState,
  parseBackupEscolas,
  saveEscolasState,
  StorageLike,
} from '../src/utils/escolasStore';
import {
  detectarChoquesSala,
  validarGeracao,
} from '../src/utils/geradorHorario';
import { mapaIndisponibilidadesSolver } from '../src/utils/indisponibilidade';
import { sanitizeMaterias } from '../src/utils/materiasCadastro';

const materiasEMPMC = sanitizeMaterias(
  undefined,
  getDefaultRegistros(),
  DEFAULT_EMAILS
);

function entry(patch: Partial<CargaAlvoEntry>): CargaAlvoEntry {
  return {
    id: 'carga-teste',
    turma: '6A',
    sigla: 'MAT',
    professor: 'MAT JORDAN',
    aulasSemana: 2,
    geminadas: 0,
    sala: '',
    ...patch,
  };
}

describe('carga-alvo: importação e geração na EMPMC', () => {
  test('importar carga atual traz 175 aulas e gerar por carga-alvo zera conflitos', () => {
    const registros = getDefaultRegistros();
    const cargaAlvo = importarCargaAtual(DEFAULT_ESCOLA_CONFIG, registros);
    expect(resumoCargaAlvo(cargaAlvo).totalAulas).toBe(175);
    expect(cargaAlvo.length).toBe(57);
    expect(resumoCargaAlvo(cargaAlvo).semProfessor).toBe(0);

    const kenia = cargaAlvo.filter((e) => e.professor === 'CIE KÊNIA');
    expect(kenia.map((e) => e.turma).sort()).toEqual(['6A', '7B', '8C']);
    expect(kenia.every((e) => e.aulasSemana === 3)).toBe(true);
    expect(kenia.every((e) => e.sala === 'SALA BEYONCÉ')).toBe(true);

    // Importada da grade atual, a carga fecha cada turma: sem inconsistência.
    expect(
      validarCargaAlvo({
        config: DEFAULT_ESCOLA_CONFIG,
        registros,
        cargaAlvo,
        materias: materiasEMPMC,
      })
    ).toEqual([]);

    const { modelo, resultado } = gerarAPartirCargaAlvo(
      DEFAULT_ESCOLA_CONFIG,
      registros,
      cargaAlvo,
      materiasEMPMC,
      { seed: 2027, tempoSuaveMs: 200 }
    );
    expect(resultado.totalAulas).toBe(175);
    expect(resultado.alocadas).toBe(175);
    expect(resultado.naoAlocadas).toEqual([]);
    expect(resultado.custoDuro).toBe(0);
    expect(resultado.conflitosRestantes).toEqual([]);
    expect(validarGeracao(modelo, resultado)).toEqual([]);
    expect(detectarChoquesSala(resultado.registros)).toEqual([]);
    expect(resultado.registros.length).toBe(registros.length);
    // KÊNIA continua com as 9 aulas de Ciências na prévia.
    expect(
      resultado.registros.filter((r) => r.professor === 'CIE KÊNIA').length
    ).toBe(9);
  });
});

describe('carga-alvo: cadastro', () => {
  test('sanitize funde repetidas, canonicaliza turma e limita números', () => {
    const lista = sanitizeCargaAlvo(
      [
        entry({ id: 'a', turma: '6a', aulasSemana: 2, geminadas: 1 }),
        entry({ id: 'b', turma: '6A', aulasSemana: 3, sala: 'SALA X' }),
        entry({ id: 'c', turma: '', sigla: 'CIE' }),
        entry({ id: 'd', sigla: 'cie', professor: 'CIE KÊNIA', aulasSemana: 999 }),
        'lixo',
      ],
      DEFAULT_ESCOLA_CONFIG
    );
    expect(lista.length).toBe(2);
    expect(lista[0].turma).toBe('6A');
    expect(lista[0].aulasSemana).toBe(5);
    expect(lista[0].sala).toBe('SALA X');
    expect(lista[1].sigla).toBe('CIE');
    expect(lista[1].aulasSemana).toBe(70);
  });

  test('professor derivado só quando há um único da matéria', () => {
    const professores = ['CIE KÊNIA', 'MAT JORDAN', 'MAT OUTRO', 'PORT GISELLA'];
    expect(professoresDaMateria('CIE', professores)).toEqual(['CIE KÊNIA']);
    expect(professorDerivadoDaMateria('CIE', professores)).toBe('CIE KÊNIA');
    expect(professorDerivadoDaMateria('MAT', professores)).toBe('');
    expect(professorDerivadoDaMateria('GEO', professores)).toBe('');
  });

  test('rótulo usa a matéria da linha e preserva o nome (KÊNIA)', () => {
    expect(rotuloCargaAlvo(entry({ professor: 'CIE KÊNIA' }), materiasEMPMC)).toBe(
      'MAT KÊNIA'
    );
    expect(
      rotuloCargaAlvo(entry({ sigla: 'CIE', professor: 'CIE KÊNIA' }), materiasEMPMC)
    ).toBe('CIE KÊNIA');
  });

  test('atualizar, remover e renomear professor/matéria acompanham a carga', () => {
    const lista = [
      entry({ id: 'a' }),
      entry({ id: 'b', sigla: 'CIE', professor: 'CIE KÊNIA' }),
    ];
    const atualizada = atualizarEntradaCargaAlvo(lista, 'a', {
      aulasSemana: 5,
    });
    expect(atualizada.find((e) => e.id === 'a')?.aulasSemana).toBe(5);
    expect(removerEntradaCargaAlvo(lista, 'a').map((e) => e.id)).toEqual(['b']);

    const renomeada = renomearProfessorCargaAlvo(
      lista,
      'CIE KÊNIA',
      'CIE KÊNIA SOUZA'
    );
    expect(renomeada[1].professor).toBe('CIE KÊNIA SOUZA');

    const siglaNova = renomearMateriaCargaAlvo(lista, 'CIE', 'CIEN');
    expect(siglaNova[1].sigla).toBe('CIEN');
    expect(siglaNova[1].professor).toBe('CIEN KÊNIA');
  });
});

describe('carga-alvo: validação de consistência', () => {
  const configPequena: EscolaConfig = {
    ...DEFAULT_ESCOLA_CONFIG,
    turmas: [{ id: 'turma-6a', nome: '6A' }],
    dias: [DEFAULT_ESCOLA_CONFIG.dias[0]],
    horarios: DEFAULT_ESCOLA_CONFIG.horarios.slice(0, 2),
  };
  const registrosFixos: RegistroAula[] = [
    {
      dia: 'Segunda-feira',
      horario: '1°',
      turma: '6A',
      professor: 'VIVÊNCIA',
      salaRef: '',
      tipo: 'especial',
    },
  ];

  test('sinaliza turma excedendo, matéria sem professor e professor sem horários', () => {
    const problemas = validarCargaAlvo({
      config: configPequena,
      registros: registrosFixos,
      cargaAlvo: [
        entry({ id: 'a', aulasSemana: 3, professor: '' }),
        entry({
          id: 'b',
          sigla: 'CIE',
          professor: 'CIE KÊNIA',
          aulasSemana: 2,
          geminadas: 2,
        }),
      ],
      materias: materiasEMPMC,
      indisponibilidades: [
        {
          professor: 'CIE KÊNIA',
          slots: ['Segunda-feira|1°', 'Segunda-feira|2°'],
        },
      ],
    });
    const tipos = problemas.map((p) => p.tipo);
    expect(tipos).toContain('sem-professor');
    expect(tipos).toContain('turma-excede');
    expect(tipos).toContain('professor-excede');
    expect(tipos).toContain('item-excede');
    expect(tipos).toContain('geminadas-excede');
    const turmaExcede = problemas.find((p) => p.tipo === 'turma-excede');
    expect(turmaExcede?.severidade).toBe('erro');
    expect(turmaExcede?.mensagem).toContain('5 aulas/semana');
    expect(turmaExcede?.mensagem).toContain('1 horários livres');
    const professorExcede = problemas.find(
      (p) => p.tipo === 'professor-excede'
    );
    expect(professorExcede?.mensagem).toContain('KÊNIA');
  });

  test('carga vazia e turma fora da configuração são avisadas sem travar', () => {
    expect(
      validarCargaAlvo({
        config: configPequena,
        registros: [],
        cargaAlvo: [],
      })[0].tipo
    ).toBe('vazia');

    const problemas = validarCargaAlvo({
      config: configPequena,
      registros: [],
      cargaAlvo: [entry({ turma: '9Z', aulasSemana: 1 })],
      materias: materiasEMPMC,
    });
    expect(problemas.map((p) => p.tipo)).toContain('turma-fora-config');
  });
});

describe('carga-alvo: geração', () => {
  const config: EscolaConfig = {
    ...DEFAULT_ESCOLA_CONFIG,
    turmas: [
      { id: 'turma-6a', nome: '6A' },
      { id: 'turma-7b', nome: '7B' },
    ],
    dias: DEFAULT_ESCOLA_CONFIG.dias.slice(0, 2),
    horarios: DEFAULT_ESCOLA_CONFIG.horarios.slice(0, 3),
  };

  test('respeita indisponibilidade, geminadas e sala', () => {
    const cargaAlvo = [
      entry({ id: 'a', aulasSemana: 4, geminadas: 1, sala: 'SALA X' }),
      entry({
        id: 'b',
        sigla: 'PORT',
        professor: 'PORT GISELLA',
        aulasSemana: 2,
      }),
      entry({
        id: 'c',
        turma: '7B',
        sigla: 'CIE',
        professor: 'CIE KÊNIA',
        aulasSemana: 3,
        sala: 'SALA BEYONCÉ',
      }),
      entry({ id: 'd', turma: '7B', aulasSemana: 2, sala: 'SALA X' }),
      entry({
        id: 'e',
        turma: '7B',
        sigla: 'PORT',
        professor: 'PORT GISELLA',
        aulasSemana: 1,
      }),
    ];
    const indisponibilidades = [
      { professor: 'CIE KÊNIA', slots: ['Segunda-feira|1°'] },
    ];
    const opcoes = {
      seed: 7,
      tempoSuaveMs: 0,
      indisponibilidades: mapaIndisponibilidadesSolver(
        config,
        indisponibilidades
      ),
    };
    const { modelo, resultado } = gerarAPartirCargaAlvo(
      config,
      [],
      cargaAlvo,
      materiasEMPMC,
      opcoes
    );
    expect(resultado.alocadas).toBe(12);
    expect(resultado.custoDuro).toBe(0);
    expect(validarGeracao(modelo, resultado, opcoes)).toEqual([]);
    const keniaSeg1 = resultado.registros.filter(
      (r) =>
        r.professor === 'CIE KÊNIA' &&
        r.dia === 'Segunda-feira' &&
        r.horario === '1°'
    );
    expect(keniaSeg1).toEqual([]);
  });

  test('linha sem professor fica fora com motivo, sem sumir do total', () => {
    const { resultado } = gerarAPartirCargaAlvo(
      config,
      [],
      [
        entry({ id: 'a', aulasSemana: 2 }),
        entry({
          id: 'b',
          sigla: 'CIE',
          professor: '',
          aulasSemana: 3,
        }),
      ],
      materiasEMPMC,
      { seed: 3, tempoSuaveMs: 0 }
    );
    expect(resultado.totalAulas).toBe(5);
    expect(resultado.alocadas).toBe(2);
    expect(resultado.naoAlocadas.length).toBe(3);
    expect(resultado.naoAlocadas[0].rotulo).toBe('CIE');
    expect(resultado.naoAlocadas[0].motivo).toContain('sem professor');
    expect(resultado.motivosInviabilidade.join(' ')).toContain('CIE no 6A');
  });
});

describe('carga-alvo: persistência por escola', () => {
  const cargaAlvo = [
    entry({ id: 'a', aulasSemana: 4, geminadas: 1, sala: 'SALA X' }),
    entry({ id: 'b', sigla: 'CIE', professor: 'CIE KÊNIA', aulasSemana: 3 }),
  ];

  test('duplicar e backup JSON preservam a carga-alvo; backup antigo entra vazio', () => {
    const escola = createEscolaSalva({
      config: DEFAULT_ESCOLA_CONFIG,
      registros: getDefaultRegistros(),
      emails: DEFAULT_EMAILS,
      cargaAlvo,
      feriados: [],
      controle: {},
      dispatchConfig: {
        dataInicio: '2026-03-03',
        dataFim: '2026-07-10',
        pularJaEnviados: true,
      },
    });
    expect(escola.cargaAlvo).toEqual(cargaAlvo);

    const copia = duplicateEscola(escola);
    expect(copia.cargaAlvo).toEqual(cargaAlvo);
    copia.cargaAlvo[0].aulasSemana = 9;
    expect(escola.cargaAlvo[0].aulasSemana).toBe(4);

    const payload = buildBackupPayload(escola);
    expect(payload.cargaAlvo).toEqual(cargaAlvo);
    const reimportadas = parseBackupEscolas(payload);
    expect(reimportadas[0].cargaAlvo).toEqual(cargaAlvo);

    // Campo só no nível de cima do backup também é preservado.
    const soTopo = parseBackupEscolas({
      escola: { ...payload.escola, cargaAlvo: undefined },
      cargaAlvo,
    });
    expect(soTopo[0].cargaAlvo).toEqual(cargaAlvo);

    const antigo = parseBackupEscolas({
      escolaConfig: DEFAULT_ESCOLA_CONFIG,
      registros: [],
      emails: [],
      feriados: [],
      controle: {},
      dispatchConfig: payload.dispatchConfig,
    });
    expect(antigo[0].cargaAlvo).toEqual([]);
  });

  test('estado salvo/recarregado mantém a carga-alvo da escola', () => {
    const dados = new Map<string, string>();
    const storage: StorageLike = {
      getItem: (key) => dados.get(key) ?? null,
      setItem: (key, value) => {
        dados.set(key, value);
      },
    };
    const escola = createEscolaSalva({
      config: DEFAULT_ESCOLA_CONFIG,
      registros: [],
      emails: [],
      cargaAlvo,
      feriados: [],
      controle: {},
      dispatchConfig: {
        dataInicio: '2026-03-03',
        dataFim: '2026-07-10',
        pularJaEnviados: true,
      },
    });
    saveEscolasState(storage, {
      versao: 1,
      ativaId: escola.id,
      escolas: [escola],
    });
    const recarregado = loadEscolasState(storage, () => {
      throw new Error('não deveria migrar');
    });
    expect(recarregado.escolas[0].cargaAlvo).toEqual(cargaAlvo);
  });
});
