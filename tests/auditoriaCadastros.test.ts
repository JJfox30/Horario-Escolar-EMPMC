import { describe, expect, test } from 'bun:test';
import { DEFAULT_EMAILS, getDefaultRegistros } from '../src/data/defaultSchedule';
import {
  CargaAlvoEntry,
  EmailEntry,
  MateriaEntry,
  RegistroAula,
} from '../src/types/schedule';
import {
  auditarCadastros,
  EntradaAuditoria,
  TipoProblemaAuditoria,
} from '../src/utils/auditoriaCadastros';
import { importarCargaAtual } from '../src/utils/cargaAlvo';
import { DEFAULT_ESCOLA_CONFIG } from '../src/utils/escolaConfig';
import { sanitizeMaterias } from '../src/utils/materiasCadastro';

function aula(patch: Partial<RegistroAula>): RegistroAula {
  return {
    dia: 'Segunda-feira',
    horario: '1°',
    turma: '6A',
    professor: 'MAT JORDAN',
    salaRef: '',
    tipo: 'regular',
    ...patch,
  };
}

function materia(sigla: string, nome: string): MateriaEntry {
  return { id: `materia-${sigla.toLowerCase()}`, sigla, nome };
}

function carga(patch: Partial<CargaAlvoEntry>): CargaAlvoEntry {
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

function auditar(patch: Partial<EntradaAuditoria>) {
  return auditarCadastros({
    config: DEFAULT_ESCOLA_CONFIG,
    registros: [],
    emailEntries: [],
    materias: [],
    cargaAlvo: [],
    ...patch,
  });
}

function itens(resultado: ReturnType<typeof auditar>, tipo: TipoProblemaAuditoria) {
  return resultado.grupos.find((g) => g.tipo === tipo)?.itens || [];
}

describe('auditoria de cadastros: cada tipo de problema', () => {
  test('professor na grade sem cadastro, agrupado por pessoa (KÊNIA)', () => {
    const resultado = auditar({
      registros: [
        aula({ professor: 'CIE KÊNIA', turma: '6A' }),
        aula({ professor: 'CIE KÊNIA', turma: '7B', horario: '2°' }),
        aula({ professor: 'MAT JORDAN', turma: '6A', horario: '3°' }),
      ],
      emailEntries: [{ nome: 'MAT JORDAN', email: 'jordan@escola.edu.br' }],
      materias: [materia('MAT', 'Matemática'), materia('CIE', 'Ciências')],
    });
    const semCadastro = itens(resultado, 'professor-nao-cadastrado');
    expect(semCadastro.length).toBe(1);
    expect(semCadastro[0].titulo).toBe('Cie Kênia');
    expect(semCadastro[0].detalhe).toContain('2 aulas');
    expect(semCadastro[0].totalExemplos).toBe(2);
    // Navegação: cadastrar pré-preenchido + ver aulas na grade.
    expect(semCadastro[0].acoes[0]).toMatchObject({
      aba: 'professores',
      cadastrarProfessor: 'CIE KÊNIA',
      sigla: 'CIE',
    });
    expect(semCadastro[0].acoes[1]).toMatchObject({
      aba: 'grade',
      professores: ['CIE KÊNIA'],
    });
  });

  test('cadastro só com o nome (sem sigla) casa com a grade', () => {
    const resultado = auditar({
      registros: [aula({ professor: 'CIE KÊNIA' })],
      emailEntries: [{ nome: 'KÊNIA', email: '' }],
      materias: [materia('CIE', 'Ciências')],
    });
    expect(itens(resultado, 'professor-nao-cadastrado').length).toBe(0);
    expect(itens(resultado, 'professor-sem-aula').length).toBe(0);
    // Mas a matéria segue sem professor cadastrado COM a sigla.
    expect(itens(resultado, 'materia-sem-professor').length).toBe(1);
  });

  test('aula só com a sigla é apontada como sem nome de professor', () => {
    const resultado = auditar({
      registros: [aula({ professor: 'MAT' })],
      materias: [materia('MAT', 'Matemática')],
    });
    const semCadastro = itens(resultado, 'professor-nao-cadastrado');
    expect(semCadastro.length).toBe(1);
    expect(semCadastro[0].titulo).toContain('sem nome de professor');
    expect(semCadastro[0].severidade).toBe('erro');
    expect(semCadastro[0].exemplos.length).toBe(1);
  });

  test('matéria conhecida da grade fora do cadastro de matérias', () => {
    const resultado = auditar({
      registros: [aula({ professor: 'MAT JORDAN' })],
      emailEntries: [{ nome: 'MAT JORDAN', email: '' }],
      materias: [],
    });
    const semCadastro = itens(resultado, 'materia-sem-cadastro');
    expect(semCadastro.length).toBe(1);
    expect(semCadastro[0].titulo).toBe('Matemática (MAT)');
    expect(semCadastro[0].acoes[0]).toMatchObject({
      aba: 'materias',
      cadastrarMateriaSigla: 'MAT',
      cadastrarMateriaNome: 'Matemática',
    });
    // Sigla conhecida não vira "sigla desconhecida".
    expect(itens(resultado, 'sigla-desconhecida').length).toBe(0);
  });

  test('matéria cadastrada sem professor cadastrado com a sigla', () => {
    const resultado = auditar({
      registros: [aula({ professor: 'CIE KÊNIA' })],
      emailEntries: [{ nome: 'MAT JORDAN', email: '' }],
      materias: [materia('CIE', 'Ciências'), materia('MAT', 'Matemática')],
    });
    const semProfessor = itens(resultado, 'materia-sem-professor');
    expect(semProfessor.length).toBe(1);
    expect(semProfessor[0].titulo).toBe('Ciências (CIE)');
    expect(semProfessor[0].detalhe).toContain('Cie Kênia');
    expect(semProfessor[0].acoes[0]).toMatchObject({
      aba: 'professores',
      sigla: 'CIE',
    });
  });

  test('professor cadastrado sem aula; citado só em bloco fixo é distinguido', () => {
    const resultado = auditar({
      registros: [
        aula({ professor: 'MAT JORDAN' }),
        aula({
          professor: 'GC KÊNIA, ALEX',
          tipo: 'especial',
          textoOriginal: 'GC KÊNIA, ALEX (SALA BEYONCÉ)',
          salaRef: 'SALA BEYONCÉ',
          horario: '6°',
        }),
      ],
      emailEntries: [
        { nome: 'MAT JORDAN', email: '' },
        { nome: 'CIE KÊNIA', email: '' },
        { nome: 'HIST MEL', email: '' },
      ],
      materias: [
        materia('MAT', 'Matemática'),
        materia('CIE', 'Ciências'),
        materia('HIST', 'História'),
      ],
    });
    const semAula = itens(resultado, 'professor-sem-aula');
    expect(semAula.length).toBe(2);
    const kenia = semAula.find((i) => i.titulo.includes('Kênia'));
    expect(kenia?.detalhe).toContain('bloco fixo');
    expect(kenia?.exemplos.length).toBe(1);
    const mel = semAula.find((i) => i.titulo.includes('Mel'));
    expect(mel?.detalhe).toContain('não aparece');
    expect(mel?.acoes[0]).toMatchObject({
      aba: 'professores',
      buscaProfessor: 'HIST MEL',
    });
  });

  test('bloco coletivo (vivência) não gera professor nem sigla', () => {
    const resultado = auditar({
      registros: [
        aula({
          professor: 'VIVENCIA - TURMA 1',
          tipo: 'especial',
          textoOriginal: 'VIVÊNCIA - TURMA 1',
        }),
        aula({ professor: 'CULTURA HIP-HOP', horario: '2°' }),
      ],
    });
    expect(resultado.total).toBe(0);
    expect(resultado.limpo).toBe(true);
    expect(resultado.resumo.aulasRegulares).toBe(0);
  });

  test('sigla desconhecida junta grade, cadastro e carga-alvo', () => {
    const resultado = auditar({
      registros: [aula({ professor: 'XYZ FULANO' })],
      emailEntries: [{ nome: 'XYZ FULANO', email: '' }],
      materias: [materia('MAT', 'Matemática')],
      cargaAlvo: [carga({ sigla: 'XYZ', professor: 'XYZ FULANO', aulasSemana: 1 })],
    });
    const desconhecidas = itens(resultado, 'sigla-desconhecida');
    expect(desconhecidas.length).toBe(1);
    expect(desconhecidas[0].titulo).toBe('Sigla XYZ');
    expect(desconhecidas[0].detalhe).toContain('grade');
    expect(desconhecidas[0].detalhe).toContain('cadastro de professores');
    expect(desconhecidas[0].detalhe).toContain('carga-alvo');
    // Não duplica como matéria sem cadastro.
    expect(itens(resultado, 'materia-sem-cadastro').length).toBe(0);
  });

  test('sala só é conferida com cadastro de salas', () => {
    const registros = [
      aula({ salaRef: 'SALA BEYONCÉ' }),
      aula({ salaRef: 'SALA INVENTADA', horario: '2°' }),
    ];
    const base: Partial<EntradaAuditoria> = {
      registros,
      emailEntries: [{ nome: 'MAT JORDAN', email: '' }],
      materias: [materia('MAT', 'Matemática')],
    };
    const semCadastroSalas = auditar(base);
    expect(semCadastroSalas.resumo.salasVerificadas).toBe(false);
    expect(semCadastroSalas.resumo.salasNaGrade).toBe(2);
    expect(itens(semCadastroSalas, 'sala-nao-cadastrada').length).toBe(0);

    const comCadastroSalas = auditar({
      ...base,
      salasCadastradas: ['SALA BEYONCÉ'],
    });
    expect(comCadastroSalas.resumo.salasVerificadas).toBe(true);
    const salas = itens(comCadastroSalas, 'sala-nao-cadastrada');
    expect(salas.length).toBe(1);
    expect(salas[0].titulo).toBe('Sala Inventada');
    expect(salas[0].exemplos.length).toBe(1);
  });
});

describe('auditoria de cadastros: carga-alvo × grade', () => {
  const base: Partial<EntradaAuditoria> = {
    registros: [
      aula({ professor: 'MAT JORDAN', turma: '6A' }),
      aula({ professor: 'MAT JORDAN', turma: '6A', horario: '2°' }),
      aula({ professor: 'PORT GISELLA', turma: '6A', horario: '3°' }),
    ],
    emailEntries: [
      { nome: 'MAT JORDAN', email: '' },
      { nome: 'PORT GISELLA', email: '' },
      { nome: 'CIE KÊNIA', email: '' },
    ],
    materias: [
      materia('MAT', 'Matemática'),
      materia('PORT', 'Português'),
      materia('CIE', 'Ciências'),
    ],
  };

  test('turma sem matéria esperada quando a grade tem zero', () => {
    const resultado = auditar({
      ...base,
      cargaAlvo: [
        carga({ sigla: 'MAT', aulasSemana: 2 }),
        carga({ sigla: 'CIE', professor: 'CIE KÊNIA', aulasSemana: 3 }),
      ],
    });
    expect(resultado.resumo.cargaAlvoVerificada).toBe(true);
    const semMateria = itens(resultado, 'turma-sem-materia-esperada');
    expect(semMateria.length).toBe(1);
    expect(semMateria[0].titulo).toContain('6A');
    expect(semMateria[0].titulo).toContain('Ciências (CIE)');
    expect(semMateria[0].severidade).toBe('erro');
    expect(semMateria[0].acoes).toContainEqual(
      expect.objectContaining({ aba: 'gerador' })
    );
    expect(semMateria[0].acoes).toContainEqual(
      expect.objectContaining({ aba: 'grade', turma: '6A' })
    );
    expect(itens(resultado, 'carga-divergente').length).toBe(0);
  });

  test('divergência para menos e para mais, somando linhas da mesma matéria', () => {
    const resultado = auditar({
      ...base,
      cargaAlvo: [
        // MAT: 2 + 2 = 4 esperadas, grade tem 2 -> faltam 2.
        carga({ id: 'c1', sigla: 'MAT', aulasSemana: 2 }),
        carga({ id: 'c2', sigla: 'MAT', professor: 'MAT GRAZIELA', aulasSemana: 2 }),
        // PORT: 0... linha com 0 não entra; usa outra turma abaixo.
        carga({ id: 'c3', sigla: 'PORT', professor: 'PORT GISELLA', aulasSemana: 1 }),
      ],
      emailEntries: [
        ...(base.emailEntries as EmailEntry[]),
        { nome: 'MAT GRAZIELA', email: '' },
      ],
    });
    const divergentes = itens(resultado, 'carga-divergente');
    // PORT fecha (1 × 1); só MAT diverge.
    expect(divergentes.length).toBe(1);
    expect(divergentes[0].titulo).toContain('carga-alvo 4 × grade 2');
    expect(divergentes[0].detalhe).toContain('Faltam 2 aulas');

    const acima = auditar({
      ...base,
      cargaAlvo: [carga({ sigla: 'MAT', aulasSemana: 1 })],
    });
    const divergenteAcima = itens(acima, 'carga-divergente');
    expect(divergenteAcima.length).toBe(1);
    expect(divergenteAcima[0].detalhe).toContain('acima da carga-alvo');
  });

  test('sem carga-alvo, turma × matéria não é conferida nem inventada', () => {
    const resultado = auditar({ ...base, cargaAlvo: [] });
    expect(resultado.resumo.cargaAlvoVerificada).toBe(false);
    expect(itens(resultado, 'turma-sem-materia-esperada').length).toBe(0);
    expect(itens(resultado, 'carga-divergente').length).toBe(0);
  });
});

describe('auditoria de cadastros: estado limpo e EMPMC real', () => {
  test('escola consistente fica limpa, com resumo', () => {
    const resultado = auditar({
      registros: [
        aula({ professor: 'MAT JORDAN', turma: '6A' }),
        aula({ professor: 'CIE KÊNIA', turma: '6A', horario: '2°' }),
      ],
      emailEntries: [
        { nome: 'MAT JORDAN', email: 'jordan@escola.edu.br' },
        { nome: 'CIE KÊNIA', email: '' },
      ],
      materias: [materia('MAT', 'Matemática'), materia('CIE', 'Ciências')],
      cargaAlvo: [
        carga({ sigla: 'MAT', aulasSemana: 1 }),
        carga({ id: 'c2', sigla: 'CIE', professor: 'CIE KÊNIA', aulasSemana: 1 }),
      ],
    });
    expect(resultado.limpo).toBe(true);
    expect(resultado.total).toBe(0);
    expect(resultado.grupos.every((g) => g.itens.length === 0)).toBe(true);
    expect(resultado.resumo).toMatchObject({
      aulasRegulares: 2,
      professoresNaGrade: 2,
      professoresCadastrados: 2,
      materiasCadastradas: 2,
      cargaAlvoVerificada: true,
      salasVerificadas: false,
    });
  });

  test('EMPMC (dados padrão): cadastro de professores vazio aparece na auditoria', () => {
    const registros = getDefaultRegistros();
    const materias = sanitizeMaterias(undefined, registros, DEFAULT_EMAILS);
    const resultado = auditarCadastros({
      config: DEFAULT_ESCOLA_CONFIG,
      registros,
      emailEntries: DEFAULT_EMAILS,
      materias,
      cargaAlvo: [],
    });
    expect(resultado.resumo.aulasRegulares).toBe(175);
    expect(resultado.resumo.professoresNaGrade).toBe(14);
    expect(resultado.resumo.professoresCadastrados).toBe(0);
    expect(resultado.resumo.materiasCadastradas).toBe(8);
    expect(resultado.resumo.siglasNaGrade).toBe(8);
    expect(resultado.resumo.salasNaGrade).toBe(11);
    expect(resultado.resumo.cargaAlvoVerificada).toBe(false);
    expect(resultado.resumo.salasVerificadas).toBe(false);

    const semCadastro = itens(resultado, 'professor-nao-cadastrado');
    expect(semCadastro.length).toBe(14);
    expect(semCadastro.map((i) => i.titulo)).toContain('Cie Kênia');
    expect(
      semCadastro.reduce((soma, i) => soma + i.totalExemplos, 0)
    ).toBe(175);
    // Sem professor cadastrado, as 8 matérias ficam sem professor.
    expect(itens(resultado, 'materia-sem-professor').length).toBe(8);
    // Grade e matérias estão consistentes entre si.
    expect(itens(resultado, 'materia-sem-cadastro').length).toBe(0);
    expect(itens(resultado, 'sigla-desconhecida').length).toBe(0);
    expect(itens(resultado, 'professor-sem-aula').length).toBe(0);
    expect(resultado.total).toBe(22);
  });

  test('EMPMC com professores cadastrados e carga-alvo importada fica limpa', () => {
    const registros = getDefaultRegistros();
    const materias = sanitizeMaterias(undefined, registros, DEFAULT_EMAILS);
    const professores = [
      ...new Set(
        registros
          .filter((r) => r.tipo === 'regular')
          .map((r) => r.professor.trim())
      ),
    ].filter((rotulo) => rotulo.includes(' '));
    const resultado = auditarCadastros({
      config: DEFAULT_ESCOLA_CONFIG,
      registros,
      emailEntries: professores.map((nome) => ({ nome, email: '' })),
      materias,
      cargaAlvo: importarCargaAtual(DEFAULT_ESCOLA_CONFIG, registros),
    });
    expect(resultado.resumo.cargaAlvoVerificada).toBe(true);
    expect(itens(resultado, 'turma-sem-materia-esperada').length).toBe(0);
    expect(itens(resultado, 'carga-divergente').length).toBe(0);
    expect(resultado.limpo).toBe(true);
  });

  test('auditoria não altera os dados recebidos', () => {
    const entrada: EntradaAuditoria = {
      config: DEFAULT_ESCOLA_CONFIG,
      registros: [aula({ professor: 'XYZ FULANO', salaRef: 'SALA X' })],
      emailEntries: [{ nome: 'HIST MEL', email: '' }],
      materias: [materia('MAT', 'Matemática')],
      cargaAlvo: [carga({ sigla: 'CIE', professor: '', aulasSemana: 2 })],
    };
    const antes = JSON.stringify(entrada);
    auditarCadastros(entrada);
    expect(JSON.stringify(entrada)).toBe(antes);
  });
});
