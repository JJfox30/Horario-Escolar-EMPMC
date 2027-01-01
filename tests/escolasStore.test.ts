import { describe, expect, test } from 'bun:test';
import {
  addEscolas,
  buildBackupPayload,
  createDefaultEscolaSalva,
  createEscolaSalva,
  duplicateEscola,
  ESCOLAS_STORAGE_KEY,
  getEscolaAtiva,
  loadEscolasState,
  parseBackupEscolas,
  removeEscola,
  renameEscola,
  replaceEscolaAtiva,
  saveEscolasState,
  StorageLike,
} from '../src/utils/escolasStore';
import { cloneEscolaConfig, DEFAULT_ESCOLA_CONFIG } from '../src/utils/escolaConfig';
import {
  DEFAULT_EMAILS,
  DEFAULT_FERIADOS,
  getDefaultRegistros,
} from '../src/data/defaultSchedule';

function memoryStorage(initial: Record<string, string> = {}): StorageLike & {
  data: Map<string, string>;
} {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

function legacyPacote() {
  return {
    config: cloneEscolaConfig(DEFAULT_ESCOLA_CONFIG),
    registros: getDefaultRegistros(),
    emails: [
      ...structuredClone(DEFAULT_EMAILS),
      { nome: 'MAT JORDAN', email: 'jordan@exemplo.edu' },
    ],
    feriados: structuredClone(DEFAULT_FERIADOS),
    controle: {},
    dispatchConfig: {
      dataInicio: '2026-03-03',
      dataFim: '2026-07-10',
      pularJaEnviados: true,
      limiteAulasSemanais: 15,
    },
  };
}

describe('várias escolas salvas', () => {
  test('migração da escola única: vira primeira da lista, ativa e idêntica', () => {
    const storage = memoryStorage();
    const state = loadEscolasState(storage, legacyPacote);
    expect(state.escolas).toHaveLength(1);
    const ativa = getEscolaAtiva(state);
    expect(state.ativaId).toBe(ativa.id);
    expect(ativa.config.nomeEscola).toBe('EMPMC');
    expect(ativa.config.anoLetivo).toBe(2026);
    expect(ativa.registros).toHaveLength(315);
    expect(
      ativa.registros.some((r) => r.professor.includes('KÊNIA'))
    ).toBe(true);
    expect(
      ativa.registros.some((r) => r.professor.includes('KÊNCIA'))
    ).toBe(false);

    saveEscolasState(storage, state);
    expect(storage.data.has(ESCOLAS_STORAGE_KEY)).toBe(true);
    const recarregado = loadEscolasState(storage, () => {
      throw new Error('não deveria migrar de novo');
    });
    expect(recarregado.escolas[0].registros).toHaveLength(315);
  });

  test('criar segunda escola e alternar ida e volta sem misturar dados', () => {
    let state = loadEscolasState(memoryStorage(), legacyPacote);
    const empmcId = state.ativaId;

    const emtc = createEscolaSalva({
      config: {
        ...cloneEscolaConfig(DEFAULT_ESCOLA_CONFIG),
        nomeEscola: 'EMTC',
        anoLetivo: 2027,
      },
      registros: [
        {
          dia: 'Segunda-feira',
          horario: '1°',
          turma: '6A',
          professor: 'MAT JORDAN',
          salaRef: '',
          tipo: 'regular',
        },
      ],
      emails: [{ nome: 'MAT JORDAN', email: 'jordan@exemplo.edu' }],
      feriados: [{ id: 'f-x', dataBR: '01/01/2027', descricao: 'Ano Novo' }],
      controle: {},
      dispatchConfig: {
        dataInicio: '2027-02-01',
        dataFim: '2027-07-01',
        pularJaEnviados: true,
        limiteAulasSemanais: 15,
      },
    });
    state = addEscolas(state, [emtc], 'last');
    expect(getEscolaAtiva(state).config.nomeEscola).toBe('EMTC');
    expect(getEscolaAtiva(state).registros).toHaveLength(1);

    // Edita a EMTC e volta para a EMPMC: nada vaza de uma para outra.
    state = replaceEscolaAtiva(state, {
      ...getEscolaAtiva(state),
      registros: [],
      emails: [],
      feriados: [],
    });
    state = { ...state, ativaId: empmcId };
    const empmc = getEscolaAtiva(state);
    expect(empmc.registros).toHaveLength(315);
    expect(empmc.emails.length).toBeGreaterThan(0);
    expect(empmc.feriados.length).toBeGreaterThan(0);

    state = { ...state, ativaId: emtc.id };
    expect(getEscolaAtiva(state).registros).toHaveLength(0);
    expect(getEscolaAtiva(state).emails).toHaveLength(0);
  });

  test('duplicar EMPMC, renomear a cópia e editar aula sem tocar na original', () => {
    let state = loadEscolasState(memoryStorage(), legacyPacote);
    const original = getEscolaAtiva(state);
    const aulaOriginal = { ...original.registros[0] };

    const copia = duplicateEscola(original);
    expect(copia.id).not.toBe(original.id);
    expect(copia.config.nomeEscola).toBe('Cópia de EMPMC');
    expect(copia.registros).toHaveLength(315);
    expect(copia.emails).toEqual(original.emails);
    expect(copia.feriados).toEqual(original.feriados);
    expect(copia.controle).toEqual({});

    state = addEscolas(state, [copia], 'last');
    state = renameEscola(state, copia.id, 'EMPMC', 2027);
    const renomeada = getEscolaAtiva(state);
    expect(renomeada.config.nomeEscola).toBe('EMPMC');
    expect(renomeada.config.anoLetivo).toBe(2027);

    // Edita uma aula na cópia (como faria a tela) e confere a original.
    const registrosEditados = renomeada.registros.map((r, i) =>
      i === 0 ? { ...r, professor: 'MAT OUTRO PROFESSOR' } : r
    );
    state = replaceEscolaAtiva(state, {
      ...renomeada,
      registros: registrosEditados,
    });

    const originalDepois = state.escolas.find((e) => e.id === original.id)!;
    expect(originalDepois.config.anoLetivo).toBe(2026);
    expect(originalDepois.registros[0]).toEqual(aulaOriginal);
    expect(
      originalDepois.registros.some(
        (r) => r.professor === 'MAT OUTRO PROFESSOR'
      )
    ).toBe(false);
    expect(getEscolaAtiva(state).registros[0].professor).toBe(
      'MAT OUTRO PROFESSOR'
    );
  });

  test('renomear escola ativa e inativa persiste ao recarregar', () => {
    const storage = memoryStorage();
    let state = loadEscolasState(storage, legacyPacote);
    const original = getEscolaAtiva(state);
    const copia = duplicateEscola(original);
    state = addEscolas(state, [copia], 'last');

    // Cópia ativa renomeada; original inativa renomeada em seguida.
    state = renameEscola(state, copia.id, '  EMTC  ', 2027);
    state = renameEscola(state, original.id, 'EMPMC', 2028);
    expect(getEscolaAtiva(state).config.nomeEscola).toBe('EMTC');
    expect(getEscolaAtiva(state).config.anoLetivo).toBe(2027);

    saveEscolasState(storage, state);
    const recarregado = loadEscolasState(storage, () => {
      throw new Error('não deveria migrar de novo');
    });
    expect(getEscolaAtiva(recarregado).config.nomeEscola).toBe('EMTC');
    expect(getEscolaAtiva(recarregado).config.anoLetivo).toBe(2027);
    const originalRecarregada = recarregado.escolas.find(
      (e) => e.id === original.id
    )!;
    expect(originalRecarregada.config.nomeEscola).toBe('EMPMC');
    expect(originalRecarregada.config.anoLetivo).toBe(2028);
    expect(originalRecarregada.registros).toHaveLength(315);
  });

  test('excluir escola ativa ativa outra; excluir a última entra o padrão', () => {
    let state = loadEscolasState(memoryStorage(), legacyPacote);
    const copia = duplicateEscola(getEscolaAtiva(state));
    state = addEscolas(state, [copia], 'last');
    expect(state.escolas).toHaveLength(2);

    state = removeEscola(state, copia.id);
    expect(state.escolas).toHaveLength(1);
    expect(getEscolaAtiva(state).config.nomeEscola).toBe('EMPMC');
    expect(getEscolaAtiva(state).registros).toHaveLength(315);

    state = removeEscola(state, state.ativaId);
    expect(state.escolas).toHaveLength(1);
    expect(getEscolaAtiva(state).config.nomeEscola).toBe('EMPMC');
    expect(getEscolaAtiva(state).registros).toHaveLength(315);
  });

  test('backup antigo entra como escola nova; backup novo exporta a ativa', () => {
    const state = loadEscolasState(memoryStorage(), legacyPacote);
    const ativa = getEscolaAtiva(state);

    const backupAntigo = {
      versao: 1,
      exportadoEm: '2026-12-01T00:00:00.000Z',
      escolaConfig: {
        ...cloneEscolaConfig(DEFAULT_ESCOLA_CONFIG),
        nomeEscola: 'EMTC',
        anoLetivo: 2026,
      },
      registros: getDefaultRegistros().slice(0, 10),
      emails: [],
      feriados: [],
      dispatchConfig: ativa.dispatchConfig,
    };
    const importadas = parseBackupEscolas(backupAntigo);
    expect(importadas).toHaveLength(1);
    expect(importadas[0].id).not.toBe(ativa.id);
    expect(importadas[0].config.nomeEscola).toBe('EMTC');
    expect(importadas[0].registros).toHaveLength(10);

    const comImportada = addEscolas(state, importadas, 'last');
    expect(comImportada.escolas).toHaveLength(2);
    expect(
      comImportada.escolas.find((e) => e.id === ativa.id)?.registros
    ).toHaveLength(315);

    const payload = buildBackupPayload(ativa);
    expect(payload.versao).toBe(2);
    expect(payload.escola.registros).toHaveLength(315);
    expect(payload.registros).toHaveLength(315);
    const reimportadas = parseBackupEscolas(payload);
    expect(reimportadas).toHaveLength(1);
    expect(reimportadas[0].id).not.toBe(ativa.id);
    expect(reimportadas[0].registros).toHaveLength(315);
  });

  test('professor cadastrado sem e-mail persiste na escola nova e no backup', () => {
    const storage = memoryStorage();
    let state = loadEscolasState(storage, legacyPacote);
    const nova = createEscolaSalva({
      config: {
        ...cloneEscolaConfig(DEFAULT_ESCOLA_CONFIG),
        nomeEscola: 'Escola Nova',
        anoLetivo: 2027,
      },
      registros: [],
      emails: [
        { nome: 'MAT JORDAN', email: 'jordan@escola.edu.br' },
        { nome: 'HIST MEL', email: '' },
        { nome: 'mat jordan', email: '' },
      ],
      feriados: [],
      controle: {},
      dispatchConfig: getEscolaAtiva(state).dispatchConfig,
    });
    state = addEscolas(state, [nova], 'last');
    expect(getEscolaAtiva(state).emails).toEqual([
      { nome: 'mat jordan', email: 'jordan@escola.edu.br' },
      { nome: 'HIST MEL', email: '' },
    ]);

    saveEscolasState(storage, state);
    const recarregado = loadEscolasState(storage, () => {
      throw new Error('não deveria migrar de novo');
    });
    expect(getEscolaAtiva(recarregado).registros).toHaveLength(0);
    expect(getEscolaAtiva(recarregado).emails).toHaveLength(2);

    const payload = buildBackupPayload(getEscolaAtiva(recarregado));
    const reimportadas = parseBackupEscolas(payload);
    expect(reimportadas[0].emails).toHaveLength(2);
    expect(reimportadas[0].emails.some((e) => e.nome === 'HIST MEL')).toBe(true);
  });

  test('matérias persistem por escola, na duplicação e no backup', () => {
    const storage = memoryStorage();
    let state = loadEscolasState(storage, legacyPacote);
    // Escola antiga, sem cadastro de matérias, ganha as reconhecidas da grade.
    expect(getEscolaAtiva(state).materias.map((m) => m.sigla)).toContain('MAT');
    expect(getEscolaAtiva(state).materias.map((m) => m.sigla)).toContain('CIE');

    const nova = createEscolaSalva({
      config: {
        ...cloneEscolaConfig(DEFAULT_ESCOLA_CONFIG),
        nomeEscola: 'Escola Nova',
        anoLetivo: 2027,
      },
      registros: [],
      emails: [],
      materias: [
        { id: 'materia-mat', nome: 'Matemática', sigla: 'MAT' },
        { id: 'materia-rob', nome: 'Robótica', sigla: 'ROB' },
      ],
      feriados: [],
      controle: {},
      dispatchConfig: getEscolaAtiva(state).dispatchConfig,
    });
    state = addEscolas(state, [nova], 'last');
    const copia = duplicateEscola(getEscolaAtiva(state));
    expect(copia.materias).toEqual(nova.materias);

    saveEscolasState(storage, state);
    const recarregado = loadEscolasState(storage, () => {
      throw new Error('não deveria migrar de novo');
    });
    expect(getEscolaAtiva(recarregado).materias).toHaveLength(2);

    const payload = buildBackupPayload(getEscolaAtiva(recarregado));
    expect(payload.materias).toHaveLength(2);
    const reimportadas = parseBackupEscolas(payload);
    expect(reimportadas[0].materias.map((m) => m.sigla).sort()).toEqual([
      'MAT',
      'ROB',
    ]);
  });

  test('padrão EMPMC continua disponível como escola nova', () => {
    const padrao = createDefaultEscolaSalva();
    expect(padrao.config.nomeEscola).toBe('EMPMC');
    expect(padrao.registros).toHaveLength(315);
    expect(padrao.materias.length).toBeGreaterThan(0);
  });
});
