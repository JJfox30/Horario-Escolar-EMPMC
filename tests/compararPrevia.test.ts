import { describe, expect, test } from 'bun:test';
import { getDefaultRegistros } from '../src/data/defaultSchedule';
import { EscolaConfig, RegistroAula } from '../src/types/schedule';
import {
  chaveCelulaComparacao,
  compararPreviaComAtual,
} from '../src/utils/compararPrevia';
import { DEFAULT_ESCOLA_CONFIG } from '../src/utils/escolaConfig';
import {
  construirModeloGerador,
  gerarHorario,
} from '../src/utils/geradorHorario';

const config: EscolaConfig = {
  nomeEscola: 'Teste',
  anoLetivo: 2027,
  turmas: ['6A', '7B'].map((nome) => ({ id: `turma-${nome}`, nome })),
  dias: [
    { id: 'seg', nome: 'Segunda-feira', label: 'Segunda', diaNum: 1 },
    { id: 'ter', nome: 'terça-feira', label: 'Terça', diaNum: 2 },
    { id: 'qua', nome: 'quarta-feira', label: 'Quarta', diaNum: 3 },
  ],
  horarios: ['1°', '2°', '3°', '6°'].map((rotulo) => ({
    id: `horario-${rotulo}`,
    rotulo,
    inicio: '07:00',
    fim: '07:50',
  })),
};

function aula(
  dia: string,
  horario: string,
  turma: string,
  professor: string,
  salaRef = ''
): RegistroAula {
  return { dia, horario, turma, professor, salaRef, tipo: 'regular' };
}

const blocoFixoKenia: RegistroAula = {
  dia: 'quarta-feira',
  horario: '6°',
  turma: '7B',
  professor: 'GC KÊNIA, ALEX',
  salaRef: '',
  tipo: 'especial',
  textoOriginal: 'GC KÊNIA, ALEX',
};

describe('comparar prévia × grade atual — lógica', () => {
  test('sem mudança: tudo permanece, nenhuma célula alterada', () => {
    const registros = [
      aula('Segunda-feira', '1°', '6A', 'MAT JORDAN', 'SALA 1'),
      aula('Segunda-feira', '2°', '6A', 'CIE KÊNIA', 'SALA 2'),
      blocoFixoKenia,
    ];
    const comparacao = compararPreviaComAtual({
      config,
      registrosAtuais: registros,
      registrosPrevia: registros.map((r) => ({ ...r })),
    });
    expect(comparacao.totalAtual).toBe(2);
    expect(comparacao.mudam).toBe(0);
    expect(comparacao.permanecem).toBe(2);
    expect(comparacao.percentualMudam).toBe(0);
    expect(comparacao.celulasAlteradas).toEqual([]);
    expect(comparacao.fixosAlterados).toBe(0);
    expect(
      comparacao.porProfessor.find((p) => p.rotulo === 'CIE KÊNIA')?.mudam
    ).toBe(0);
  });

  test('mudança simples: trocar duas aulas conta 2 mudando, 2 células', () => {
    const atuais = [
      aula('Segunda-feira', '1°', '6A', 'MAT JORDAN', 'SALA 1'),
      aula('Segunda-feira', '2°', '6A', 'CIE KÊNIA', 'SALA 2'),
      aula('Segunda-feira', '3°', '6A', 'PORT GISELLA', 'SALA 3'),
    ];
    const previa = [
      aula('Segunda-feira', '2°', '6A', 'MAT JORDAN', 'SALA 1'),
      aula('Segunda-feira', '1°', '6A', 'CIE KÊNIA', 'SALA 2'),
      aula('Segunda-feira', '3°', '6A', 'PORT GISELLA', 'SALA 3'),
    ];
    const comparacao = compararPreviaComAtual({
      config,
      registrosAtuais: atuais,
      registrosPrevia: previa,
    });
    expect(comparacao.mudam).toBe(2);
    expect(comparacao.permanecem).toBe(1);
    expect(comparacao.celulasAlteradas).toHaveLength(2);
    const celula = comparacao.celulasAlteradas.find(
      (c) =>
        c.chave ===
        chaveCelulaComparacao('6A', 'Segunda-feira', '1°')
    );
    expect(celula?.antes).toContain('MAT JORDAN');
    expect(celula?.depois).toContain('CIE KÊNIA');
    expect(
      comparacao.porTurma.find((t) => t.rotulo === '6A')
    ).toMatchObject({ mudam: 2, permanecem: 1, totalAtual: 3 });
    expect(
      comparacao.porTurma.find((t) => t.rotulo === '7B')
    ).toMatchObject({ mudam: 0, totalAtual: 0 });
  });

  test('mesmo lugar, outra sala: aula permanece, célula alterada só de sala', () => {
    const comparacao = compararPreviaComAtual({
      config,
      registrosAtuais: [aula('Segunda-feira', '1°', '6A', 'CIE KÊNIA', 'SALA 2')],
      registrosPrevia: [aula('Segunda-feira', '1°', '6A', 'CIE KÊNIA', 'LAB')],
    });
    expect(comparacao.mudam).toBe(0);
    expect(comparacao.permanecem).toBe(1);
    expect(comparacao.celulasAlteradas).toHaveLength(1);
    expect(comparacao.celulasAlteradas[0].soSala).toBe(true);
    expect(comparacao.celulasAlteradasSoSala).toBe(1);
  });

  test('por professor agrega turmas e matérias, identidade sem sigla (KÊNIA)', () => {
    const atuais = [
      aula('Segunda-feira', '1°', '6A', 'CIE KÊNIA'),
      aula('Segunda-feira', '2°', '7B', 'CIE KÊNIA'),
      aula('terça-feira', '1°', '6A', 'LAB KÊNIA'),
      aula('Segunda-feira', '1°', '7B', 'MAT JORDAN'),
    ];
    const previa = [
      aula('Segunda-feira', '1°', '6A', 'CIE KÊNIA'), // fica
      aula('terça-feira', '2°', '7B', 'CIE KÊNIA'), // muda
      aula('terça-feira', '1°', '6A', 'LAB KÊNIA'), // fica
      aula('terça-feira', '1°', '7B', 'MAT JORDAN'), // muda
    ];
    const comparacao = compararPreviaComAtual({
      config,
      registrosAtuais: atuais,
      registrosPrevia: previa,
    });
    const kenia = comparacao.porProfessor.find((p) => p.chave === 'KENIA');
    expect(kenia?.rotulo).toBe('CIE KÊNIA');
    expect(kenia?.rotulos).toEqual(['CIE KÊNIA', 'LAB KÊNIA']);
    expect(kenia).toMatchObject({
      totalAtual: 3,
      totalPrevia: 3,
      permanecem: 2,
      mudam: 1,
    });
    // Ordenado por quem mais muda primeiro.
    expect(comparacao.porProfessor[0].mudam).toBe(1);
    expect(
      comparacao.porTurma.reduce((s, t) => s + t.mudam, 0)
    ).toBe(comparacao.mudam);
    expect(
      comparacao.porProfessor.reduce((s, p) => s + p.mudam, 0)
    ).toBe(comparacao.mudam);
  });

  test('aula que não coube entra como removida, sem inflar o "mudam"', () => {
    const atuais = [
      aula('Segunda-feira', '1°', '6A', 'MAT JORDAN'),
      aula('Segunda-feira', '2°', '6A', 'MAT JORDAN'),
    ];
    const previa = [aula('Segunda-feira', '1°', '6A', 'MAT JORDAN')];
    const comparacao = compararPreviaComAtual({
      config,
      registrosAtuais: atuais,
      registrosPrevia: previa,
    });
    expect(comparacao).toMatchObject({
      totalAtual: 2,
      totalPrevia: 1,
      permanecem: 1,
      mudam: 0,
      removidas: 1,
      adicionadas: 0,
    });
  });

  test('conflitos antes × depois: professor, sala e indisponibilidade', () => {
    const atuais = [
      // JORDAN em duas turmas e SALA X em duas turmas, segunda 1°.
      aula('Segunda-feira', '1°', '6A', 'MAT JORDAN', 'SALA X'),
      aula('Segunda-feira', '1°', '7B', 'MAT JORDAN', 'SALA X'),
      // KÊNIA em horário marcado como indisponível.
      aula('Segunda-feira', '2°', '6A', 'CIE KÊNIA', 'SALA 2'),
      blocoFixoKenia,
    ];
    const previa = [
      aula('Segunda-feira', '1°', '6A', 'MAT JORDAN', 'SALA X'),
      aula('Segunda-feira', '2°', '7B', 'MAT JORDAN', 'SALA X'),
      aula('terça-feira', '2°', '6A', 'CIE KÊNIA', 'SALA 2'),
      blocoFixoKenia,
    ];
    const comparacao = compararPreviaComAtual({
      config,
      registrosAtuais: atuais,
      registrosPrevia: previa,
      indisponibilidades: [
        { professor: 'CIE KÊNIA', slots: ['Segunda-feira|2°', 'quarta-feira|6°'] },
      ],
    });
    expect(comparacao.conflitosProfessorAntes).toBe(1);
    expect(comparacao.conflitosProfessorDepois).toBe(0);
    expect(comparacao.conflitosSalaAntes).toBe(1);
    expect(comparacao.conflitosSalaDepois).toBe(0);
    // Regular sai do horário marcado; o bloco fixo citado continua lá.
    expect(comparacao.indisponibilidadeRegularAntes).toBe(1);
    expect(comparacao.indisponibilidadeRegularDepois).toBe(0);
    expect(comparacao.indisponibilidadeFixoAntes).toBe(1);
    expect(comparacao.indisponibilidadeFixoDepois).toBe(1);
    expect(comparacao.indisponibilidadeAntes).toBe(2);
    expect(comparacao.indisponibilidadeDepois).toBe(1);
    expect(comparacao.violacoesDepois[0].professor).toBe('CIE KÊNIA');
    expect(comparacao.violacoesDepois[0].blocoFixo).toBe(true);
  });

  test('janelas antes × depois por professor e no total', () => {
    const atuais = [
      aula('Segunda-feira', '1°', '6A', 'MAT JORDAN'),
      aula('Segunda-feira', '3°', '6A', 'MAT JORDAN'), // janela no 2°
      aula('Segunda-feira', '1°', '7B', 'CIE KÊNIA'),
    ];
    const previa = [
      aula('Segunda-feira', '1°', '6A', 'MAT JORDAN'),
      aula('Segunda-feira', '2°', '6A', 'MAT JORDAN'), // sem janela
      aula('Segunda-feira', '3°', '7B', 'CIE KÊNIA'),
      aula('Segunda-feira', '1°', '7B', 'CIE KÊNIA'), // janela no 2° dela
    ];
    const comparacao = compararPreviaComAtual({
      config,
      registrosAtuais: atuais,
      registrosPrevia: previa,
    });
    const jordan = comparacao.porProfessor.find((p) => p.chave === 'JORDAN');
    const kenia = comparacao.porProfessor.find((p) => p.chave === 'KENIA');
    expect(jordan).toMatchObject({ janelasAntes: 1, janelasDepois: 0 });
    expect(kenia).toMatchObject({ janelasAntes: 0, janelasDepois: 1 });
    expect(comparacao.janelasAntes).toBe(1);
    expect(comparacao.janelasDepois).toBe(1);
  });
});

describe('comparar prévia × grade atual — EMPMC real (semente 2027)', () => {
  test('números reais: 145 mudam, 30 permanecem, sala 4 → 0, fixos intactos', () => {
    const registros = getDefaultRegistros();
    const modelo = construirModeloGerador(DEFAULT_ESCOLA_CONFIG, registros);
    // Sem a fase suave (limitada por tempo) o resultado é determinístico.
    const resultado = gerarHorario(modelo, { seed: 2027, tempoSuaveMs: 0 });
    expect(resultado.alocadas).toBe(175);
    expect(resultado.custoDuro).toBe(0);

    const comparacao = compararPreviaComAtual({
      config: DEFAULT_ESCOLA_CONFIG,
      registrosAtuais: registros,
      registrosPrevia: resultado.registros,
      indisponibilidades: [
        { professor: 'CIE KÊNIA', slots: ['quarta-feira|6°'] },
      ],
    });
    expect(comparacao.totalAtual).toBe(175);
    expect(comparacao.totalPrevia).toBe(175);
    expect(comparacao.mudam).toBe(145);
    expect(comparacao.permanecem).toBe(30);
    expect(comparacao.adicionadas).toBe(0);
    expect(comparacao.removidas).toBe(0);
    expect(comparacao.celulasAlteradas).toHaveLength(145);
    expect(comparacao.totalFixosAtual).toBe(140);
    expect(comparacao.fixosAlterados).toBe(0);
    expect(comparacao.conflitosProfessorAntes).toBe(0);
    expect(comparacao.conflitosProfessorDepois).toBe(0);
    expect(comparacao.conflitosSalaAntes).toBe(4);
    expect(comparacao.conflitosSalaDepois).toBe(0);
    // Bloco fixo da KÊNIA (GC, 8C, quarta 6°) segue sinalizado dos dois lados.
    expect(comparacao.indisponibilidadeFixoAntes).toBe(1);
    expect(comparacao.indisponibilidadeFixoDepois).toBe(1);
    expect(comparacao.indisponibilidadeRegularDepois).toBe(0);
    expect(comparacao.janelasAntes).toBe(35);
    expect(comparacao.janelasDepois).toBe(resultado.janelas);

    const kenia = comparacao.porProfessor.find(
      (p) => p.rotulo === 'CIE KÊNIA'
    );
    expect(kenia).toMatchObject({ totalAtual: 9, mudam: 8, permanecem: 1 });
    expect(comparacao.porProfessor).toHaveLength(14);
    expect(
      comparacao.porProfessor.reduce((s, p) => s + p.mudam, 0)
    ).toBe(145);
    expect(comparacao.porTurma.map((t) => t.rotulo)).toEqual([
      '6A',
      '7B',
      '8C',
      '8D',
      '9E',
      '9F',
      '9G',
    ]);
    expect(comparacao.porTurma.reduce((s, t) => s + t.mudam, 0)).toBe(145);
    expect(
      comparacao.porTurma.every((t) => t.mudam + t.permanecem === 25)
    ).toBe(true);
  });

  test('com fase suave os invariantes se mantêm (mudam + permanecem = 175)', () => {
    const registros = getDefaultRegistros();
    const modelo = construirModeloGerador(DEFAULT_ESCOLA_CONFIG, registros);
    const resultado = gerarHorario(modelo, { seed: 2027, tempoSuaveMs: 200 });
    const comparacao = compararPreviaComAtual({
      config: DEFAULT_ESCOLA_CONFIG,
      registrosAtuais: registros,
      registrosPrevia: resultado.registros,
    });
    expect(comparacao.mudam + comparacao.permanecem).toBe(175);
    expect(comparacao.conflitosSalaAntes).toBe(4);
    expect(comparacao.conflitosSalaDepois).toBe(0);
    expect(comparacao.fixosAlterados).toBe(0);
    expect(comparacao.janelasDepois).toBe(resultado.janelas);
    // Célula alterada = aula que mudou de lugar + aula que ficou e só
    // trocou de sala no texto (sala temática modal da prévia).
    expect(comparacao.celulasAlteradas).toHaveLength(
      comparacao.mudam + comparacao.celulasAlteradasSoSala
    );
  });
});
