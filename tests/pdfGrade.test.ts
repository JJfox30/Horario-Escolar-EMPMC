import { describe, expect, test } from 'bun:test';
import { getDefaultRegistros } from '../src/data/defaultSchedule';
import { RegistroAula } from '../src/types/schedule';
import { DEFAULT_ESCOLA_CONFIG } from '../src/utils/escolaConfig';
import { buildGradePDF } from '../src/utils/pdfExporter';
import {
  PaginaPdfGrade,
  descricaoRegistroPdf,
  montarPaginasPdfGrade,
  nomeArquivoPdfGrade,
  nomeMateriaPdf,
  professoresPdfGrade,
  separarSiglaNome,
} from '../src/utils/pdfGrade';

const config = DEFAULT_ESCOLA_CONFIG;
const registros = getDefaultRegistros();

function celula(pagina: PaginaPdfGrade, diaLabel: string, horario: string) {
  const coluna = pagina.dias.indexOf(diaLabel);
  const linha = pagina.linhas.find((l) => l.horario === horario);
  return linha?.celulas[coluna];
}

describe('PDF da grade por turma', () => {
  test('todas as turmas: uma página por turma da config, dias × horários', () => {
    const paginas = montarPaginasPdfGrade({ registros, config, modo: 'turma' });
    expect(paginas.map((p) => p.chave)).toEqual([
      '6A', '7B', '8C', '8D', '9E', '9F', '9G',
    ]);
    paginas.forEach((pagina) => {
      expect(pagina.titulo).toBe(`Turma ${pagina.chave}`);
      expect(pagina.dias).toEqual([
        'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta',
      ]);
      expect(pagina.linhas.map((l) => l.horario)).toEqual([
        '1°', '2°', '3°', '4°', '5°', '6°', '7°', '8°', '9°',
      ]);
      expect(pagina.linhas[0].faixa).toBe('07:00–07:50');
      // Grade padrão EMPMC é cheia: 5 dias × 9 horários ocupados.
      expect(pagina.celulasOcupadas).toBe(45);
      expect(pagina.totalAulas).toBe(45);
    });
  });

  test('célula traz matéria por extenso, professor e sala (KÊNIA)', () => {
    const [pagina8C] = montarPaginasPdfGrade({
      registros,
      config,
      modo: 'turma',
      selecao: '8c',
    });
    expect(pagina8C.chave).toBe('8C');
    const segunda6 = celula(pagina8C, 'Segunda', '6°');
    expect(segunda6?.texto).toBe('Ciências — KÊNIA\nSALA BEYONCÉ');
    expect(segunda6?.tipo).toBe('regular');
    expect(segunda6?.corChave).toBe('CIE KÊNIA');
  });

  test('atividade especial entra na página da turma com o rótulo completo', () => {
    const [pagina6A] = montarPaginasPdfGrade({
      registros,
      config,
      modo: 'turma',
      selecao: '6A',
    });
    const segunda1 = celula(pagina6A, 'Segunda', '1°');
    expect(segunda1?.texto).toContain('VIVÊNCIA');
    expect(segunda1?.tipo).toBe('especial');
  });

  test('seleção inexistente devolve nenhuma página', () => {
    expect(
      montarPaginasPdfGrade({ registros, config, modo: 'turma', selecao: '5Z' })
    ).toEqual([]);
  });

  test('duas aulas na mesma célula aparecem as duas (choque não some)', () => {
    const choque: RegistroAula[] = [
      {
        dia: 'Segunda-feira', horario: '1°', turma: '6A',
        professor: 'MAT JORDAN', salaRef: 'SALA A', tipo: 'regular',
      },
      {
        dia: 'Segunda-feira', horario: '1°', turma: '6A',
        professor: 'CIE KÊNIA', salaRef: 'SALA B', tipo: 'regular',
      },
    ];
    const [pagina] = montarPaginasPdfGrade({
      registros: choque,
      config,
      modo: 'turma',
      selecao: '6A',
    });
    const texto = celula(pagina, 'Segunda', '1°')?.texto || '';
    expect(texto).toContain('Ciências — KÊNIA');
    expect(texto).toContain('Matemática — JORDAN');
    expect(pagina.totalAulas).toBe(2);
    expect(pagina.celulasOcupadas).toBe(1);
    // Horário vazio continua na matriz, marcado como vazio.
    expect(celula(pagina, 'Sexta', '9°')).toEqual({
      texto: '—', vazia: true, tipo: 'vazia', corChave: null,
    });
  });
});

describe('PDF da grade por professor', () => {
  test('todos: sem duplicar a mesma pessoa e incluindo cadastrado sem aula', () => {
    const professores = professoresPdfGrade({
      registros,
      config,
      modo: 'professor',
      professores: [
        'CIE KÊNIA', 'MAT KÊNIA', 'MAT JORDAN', 'PORT NOVATA',
        'CULTURA HIP-HOP',
      ],
    });
    // Mesma pessoa com duas siglas entra uma vez; coletivo não é professor.
    expect(professores).toEqual(['CIE KÊNIA', 'MAT JORDAN', 'PORT NOVATA']);

    const paginas = montarPaginasPdfGrade({
      registros,
      config,
      modo: 'professor',
      professores: ['PORT NOVATA'],
    });
    expect(paginas).toHaveLength(1);
    expect(paginas[0].totalAulas).toBe(0);
    expect(paginas[0].subtitulo).toContain('Sem aulas');
  });

  test('um professor: turma, matéria e sala por célula (KÊNIA)', () => {
    const [pagina] = montarPaginasPdfGrade({
      registros,
      config,
      modo: 'professor',
      selecao: 'CIE KÊNIA',
    });
    expect(pagina.titulo).toBe('Professor(a) KÊNIA (Ciências)');
    expect(celula(pagina, 'Segunda', '6°')?.texto).toBe(
      '8C · Ciências\nSALA BEYONCÉ'
    );
    expect(celula(pagina, 'Segunda', '7°')?.texto).toBe(
      '7B · Ciências\nSALA BEYONCÉ'
    );
    // Bloco fixo citado (GC de quarta 6°) conta e aparece com o rótulo.
    expect(celula(pagina, 'Quarta', '6°')?.texto).toContain('GC KÊNIA');
    expect(pagina.totalAulas).toBeGreaterThan(0);
    expect(pagina.subtitulo).toContain('aula(s)/bloco(s) na semana');
  });

  test('janela entre ocupações é marcada na página do professor', () => {
    const esparso: RegistroAula[] = [
      {
        dia: 'terça-feira', horario: '1°', turma: '6A',
        professor: 'MAT JORDAN', salaRef: '', tipo: 'regular',
      },
      {
        dia: 'terça-feira', horario: '4°', turma: '7B',
        professor: 'MAT JORDAN', salaRef: '', tipo: 'regular',
      },
    ];
    const [pagina] = montarPaginasPdfGrade({
      registros: esparso,
      config,
      modo: 'professor',
      selecao: 'MAT JORDAN',
    });
    expect(celula(pagina, 'Terça', '2°')?.tipo).toBe('janela');
    expect(celula(pagina, 'Terça', '2°')?.texto).toBe('janela');
    expect(celula(pagina, 'Segunda', '2°')?.tipo).toBe('vazia');
  });
});

describe('matéria e nome do arquivo', () => {
  test('cadastro de matérias da escola vence o nome conhecido', () => {
    const materias = [{ id: 'm1', nome: 'Ciências da Natureza', sigla: 'CIE' }];
    expect(nomeMateriaPdf('CIE', materias)).toBe('Ciências da Natureza');
    expect(nomeMateriaPdf('CIE')).toBe('Ciências');
    expect(nomeMateriaPdf('XYZ')).toBe('XYZ');
    expect(separarSiglaNome('CIE KÊNIA')).toEqual({
      sigla: 'CIE',
      nome: 'KÊNIA',
    });
    expect(
      descricaoRegistroPdf(
        {
          dia: 'Segunda-feira', horario: '6°', turma: '8C',
          professor: 'CIE KÊNIA', salaRef: 'SALA BEYONCÉ', tipo: 'regular',
        },
        materias
      )
    ).toBe('Ciências da Natureza — KÊNIA');
  });

  test('nome do arquivo descritivo e sem acento', () => {
    expect(nomeArquivoPdfGrade(config, 'turma', null)).toBe(
      'grade-empmc-2026-todas-as-turmas.pdf'
    );
    expect(nomeArquivoPdfGrade(config, 'turma', '6A')).toBe(
      'grade-empmc-2026-turma-6a.pdf'
    );
    expect(nomeArquivoPdfGrade(config, 'professor', 'CIE KÊNIA')).toBe(
      'grade-empmc-2026-professor-cie-kenia.pdf'
    );
    expect(nomeArquivoPdfGrade(config, 'professor', null)).toBe(
      'grade-empmc-2026-todos-os-professores.pdf'
    );
  });
});

describe('arquivo PDF gerado', () => {
  test('uma página física A4 por turma/professor, sem transbordar', () => {
    const turmas = montarPaginasPdfGrade({ registros, config, modo: 'turma' });
    const docTurmas = buildGradePDF({ paginas: turmas, config });
    expect(docTurmas.getNumberOfPages()).toBe(turmas.length);
    expect(docTurmas.internal.pageSize.getWidth()).toBeCloseTo(297, 0);
    expect(docTurmas.internal.pageSize.getHeight()).toBeCloseTo(210, 0);

    const professores = montarPaginasPdfGrade({
      registros,
      config,
      modo: 'professor',
    });
    const docProfessores = buildGradePDF({ paginas: professores, config });
    expect(docProfessores.getNumberOfPages()).toBe(professores.length);

    const [uma] = montarPaginasPdfGrade({
      registros,
      config,
      modo: 'professor',
      selecao: 'CIE KÊNIA',
    });
    expect(buildGradePDF({ paginas: [uma], config }).getNumberOfPages()).toBe(1);
  });

  test('sem páginas gera um PDF de aviso em vez de quebrar', () => {
    const doc = buildGradePDF({ paginas: [], config });
    expect(doc.getNumberOfPages()).toBe(1);
    const bytes = new Uint8Array(doc.output('arraybuffer'));
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('%PDF');
  });
});
