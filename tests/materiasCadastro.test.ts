import { describe, expect, test } from 'bun:test';
import {
  parseListaMaterias,
  renameMateria,
  sanitizeMaterias,
} from '../src/utils/materiasCadastro';

describe('cadastro separado de matérias', () => {
  test('migração reconhece matérias da grade e do cadastro', () => {
    const materias = sanitizeMaterias(
      undefined,
      [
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
          professor: 'CIE KÊNIA',
          salaRef: '',
          tipo: 'regular',
        },
      ],
      [{ nome: 'PORT GISELLA', email: '' }]
    );
    expect(materias.map((m) => `${m.sigla}:${m.nome}`)).toEqual([
      'CIE:Ciências',
      'MAT:Matemática',
      'PORT:Português',
    ]);
  });

  test('colar lista aceita nome/sigla em formatos comuns', () => {
    const result = parseListaMaterias(
      [
        'Matéria; Sigla',
        'Matemática; MAT',
        'PORT - Português',
        'Ciências',
        'HIST História',
      ].join('\n'),
      []
    );
    expect(result.importadas).toBe(4);
    expect(result.ignoradas).toBe(0);
    expect(result.entries.map((m) => m.sigla).sort()).toEqual([
      'CIEN',
      'HIST',
      'MAT',
      'PORT',
    ]);
  });

  test('editar sigla atualiza aulas, professores e controle', () => {
    const result = renameMateria(
      {
        materias: [{ id: 'materia-cie', nome: 'Ciências', sigla: 'CIE' }],
        registros: [
          {
            dia: 'Segunda-feira',
            horario: '1°',
            turma: '6A',
            professor: 'CIE KÊNIA',
            salaRef: 'LAB',
            tipo: 'regular',
            textoOriginal: 'CIE KÊNIA (LAB)',
          },
        ],
        emailEntries: [{ nome: 'CIE KÊNIA', email: 'kenia@escola.edu.br' }],
        controle: {
          'CIE KENIA': {
            chaveNormalizada: 'CIE KENIA',
            nomeOriginal: 'CIE KÊNIA',
            email: 'kenia@escola.edu.br',
            dataEnvio: '01/01/2027 10:00',
            status: 'OK',
          },
        },
      },
      'CIE',
      'Ciências',
      'CIEN'
    );
    expect(result.aulasAtualizadas).toBe(1);
    expect(result.professoresAtualizados).toBe(1);
    expect(result.materias[0].sigla).toBe('CIEN');
    expect(result.registros[0].professor).toBe('CIEN KÊNIA');
    expect(result.registros[0].textoOriginal).toBe('CIEN KÊNIA (LAB)');
    expect(result.emailEntries[0].nome).toBe('CIEN KÊNIA');
    expect(result.controle['CIEN KENIA'].nomeOriginal).toBe('CIEN KÊNIA');
  });
});
