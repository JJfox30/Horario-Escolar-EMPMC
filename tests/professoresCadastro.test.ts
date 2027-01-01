import { describe, expect, test } from 'bun:test';
import {
  mergeProfessores,
  parseListaProfessores,
  renameProfessor,
  upsertProfessor,
} from '../src/utils/professoresCadastro';

describe('cadastro de professores em escola nova', () => {
  test('lista colada aparece mesmo sem nenhuma aula na grade', () => {
    const result = parseListaProfessores(
      [
        'MAT JORDAN\tjordan@escola.edu.br',
        'PORT GISELLA, gisella@escola.edu.br',
        'CIEN KÊNIA <kenia@escola.edu.br>',
        'HIST MEL',
      ].join('\n'),
      []
    );

    expect(result.importados).toBe(4);
    expect(result.ignorados).toBe(0);
    expect(mergeProfessores([], result.entries)).toEqual([
      'CIEN KÊNIA',
      'HIST MEL',
      'MAT JORDAN',
      'PORT GISELLA',
    ]);
    expect(result.entries.find((e) => e.nome === 'HIST MEL')?.email).toBe('');
  });

  test('aceita cabeçalho, e-mail antes do nome e não duplica professor', () => {
    const result = parseListaProfessores(
      [
        'Nome\tEmail',
        'jordan@escola.edu.br\tMAT JORDAN',
        'mat jordan; jordan.novo@escola.edu.br',
        'linha-invalida@',
      ].join('\n'),
      [{ nome: 'MAT JORDAN', email: 'antigo@escola.edu.br' }]
    );

    expect(result.importados).toBe(1);
    expect(result.ignorados).toBe(1);
    expect(result.entries).toEqual([
      { nome: 'mat jordan', email: 'jordan.novo@escola.edu.br' },
    ]);
  });

  test('união grade + cadastro não duplica por acento/caixa', () => {
    expect(
      mergeProfessores(
        ['CIEN KÊNIA', 'MAT JORDAN'],
        [
          { nome: 'cien kenia', email: 'kenia@escola.edu.br' },
          { nome: 'GEO ANA', email: '' },
        ]
      )
    ).toEqual(['CIEN KÊNIA', 'GEO ANA', 'MAT JORDAN']);
  });

  test('adicionar manualmente e limpar e-mail mantém o professor', () => {
    let entries = upsertProfessor([], '  MAT   JORDAN ', 'JORDAN@ESCOLA.EDU.BR');
    expect(entries).toEqual([
      { nome: 'MAT JORDAN', email: 'jordan@escola.edu.br' },
    ]);
    entries = upsertProfessor(entries, 'MAT JORDAN', '');
    expect(entries).toEqual([{ nome: 'MAT JORDAN', email: '' }]);
  });

  test('editar registro atualiza cadastro, aulas e controle de envio', () => {
    const result = renameProfessor(
      {
        registros: [
          {
            dia: 'Segunda-feira',
            horario: '1°',
            turma: '6A',
            professor: 'CIEN KENCIA',
            salaRef: 'LAB',
            tipo: 'regular',
            textoOriginal: 'CIEN KENCIA (LAB)',
          },
          {
            dia: 'Terça-feira',
            horario: '2°',
            turma: '7B',
            professor: 'MAT JORDAN',
            salaRef: '',
            tipo: 'regular',
            textoOriginal: 'MAT JORDAN',
          },
        ],
        emailEntries: [
          { nome: 'CIEN KENCIA', email: 'antigo@escola.edu.br' },
          { nome: 'MAT JORDAN', email: 'jordan@escola.edu.br' },
        ],
        controle: {
          'CIEN KENCIA': {
            chaveNormalizada: 'CIEN KENCIA',
            nomeOriginal: 'CIEN KENCIA',
            email: 'antigo@escola.edu.br',
            dataEnvio: '01/01/2027 10:00',
            status: 'OK',
          },
        },
      },
      'CIEN KENCIA',
      'CIEN KÊNIA',
      'kenia@escola.edu.br'
    );

    expect(result.aulasAtualizadas).toBe(1);
    expect(result.merged).toBe(false);
    expect(result.registros[0].professor).toBe('CIEN KÊNIA');
    expect(result.registros[0].textoOriginal).toBe('CIEN KÊNIA (LAB)');
    expect(result.registros[1].professor).toBe('MAT JORDAN');
    expect(result.emailEntries).toContainEqual({
      nome: 'CIEN KÊNIA',
      email: 'kenia@escola.edu.br',
    });
    expect(result.controle['CIEN KENCIA']).toBeUndefined();
    expect(result.controle['CIEN KENIA'].nomeOriginal).toBe('CIEN KÊNIA');
    expect(result.controle['CIEN KENIA'].email).toBe('kenia@escola.edu.br');
  });

  test('editar para nome existente une os registros', () => {
    const result = renameProfessor(
      {
        registros: [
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
            professor: 'MAT JORDAN FELIPE',
            salaRef: '',
            tipo: 'regular',
          },
        ],
        emailEntries: [
          { nome: 'MAT JORDAN', email: '' },
          { nome: 'MAT JORDAN FELIPE', email: 'jordan@escola.edu.br' },
        ],
        controle: {},
      },
      'MAT JORDAN',
      'MAT JORDAN FELIPE',
      'jordan@escola.edu.br'
    );
    expect(result.merged).toBe(true);
    expect(result.aulasAtualizadas).toBe(1);
    expect(result.registros.every((r) => r.professor === 'MAT JORDAN FELIPE')).toBe(true);
    expect(result.emailEntries).toHaveLength(1);
  });
});
