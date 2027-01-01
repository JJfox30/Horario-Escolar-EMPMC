import { describe, expect, test } from 'bun:test';
import {
  mergeProfessores,
  parseListaProfessores,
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
});
