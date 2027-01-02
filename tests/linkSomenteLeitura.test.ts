import { describe, expect, test } from 'bun:test';
import { getDefaultRegistros } from '../src/data/defaultSchedule';
import { DEFAULT_ESCOLA_CONFIG } from '../src/utils/escolaConfig';
import {
  avaliarTamanhoUrl,
  codificarSnapshotLeitura,
  construirUrlLeitura,
  decodificarSnapshotLeitura,
  extrairValorLeitura,
  LIMITE_URL_LEITURA,
  montarSnapshotProfessor,
  montarSnapshotTurma,
} from '../src/utils/linkSomenteLeitura';

const config = DEFAULT_ESCOLA_CONFIG;
const registros = getDefaultRegistros();
const geradoEm = new Date('2027-01-02T12:00:00.000Z');
const BASE = 'https://horario-escolar-empmc.vercel.app/';

describe('link somente leitura — retrato mínimo', () => {
  test('turma 6A: só registros dela, com professor e sala', () => {
    const snap = montarSnapshotTurma({ config, registros, turma: '6A', geradoEm });
    expect(snap.tipo).toBe('turma');
    expect(snap.alvo).toBe('6A');
    expect(snap.escola).toBe(config.nomeEscola);
    expect(snap.geradoEm).toBe(geradoEm.toISOString());
    expect(snap.celulas.length).toBeGreaterThan(0);
    // Nenhuma outra turma vaza: principal é professor/bloco, nunca turma.
    const turmas = config.turmas.map((t) => t.nome);
    snap.celulas.forEach((c) => {
      expect(turmas).not.toContain(c.principal);
      expect(c.dia).toBeGreaterThanOrEqual(0);
      expect(c.dia).toBeLessThan(snap.dias.length);
      expect(c.horario).toBeLessThan(snap.horarios.length);
    });
    expect(
      snap.celulas.some((c) => c.principal.includes('KÊNIA'))
    ).toBe(true);
  });

  test('professor KÊNIA: turma/matéria/sala, sem citar colegas do bloco', () => {
    const snap = montarSnapshotProfessor({
      config,
      registros,
      professor: 'CIE KÊNIA',
      geradoEm,
    });
    expect(snap.tipo).toBe('professor');
    expect(snap.alvo).toBe('CIE KÊNIA');
    expect(snap.celulas.length).toBeGreaterThan(0);
    const texto = JSON.stringify(snap.celulas);
    // Bloco GC cita ALEX/LUIZ/ROXINHA na grade; no link, não.
    expect(texto).not.toContain('ALEX');
    expect(texto).not.toContain('ROXINHA');
    expect(snap.celulas.some((c) => c.detalhe.includes('CIE'))).toBe(true);
    expect(snap.celulas.some((c) => c.detalhe.includes('bloco fixo'))).toBe(true);
  });

  test('alvo sem aula gera retrato vazio (UI avisa, não compartilha)', () => {
    const snap = montarSnapshotTurma({
      config,
      registros,
      turma: 'TURMA INEXISTENTE',
      geradoEm,
    });
    expect(snap.celulas).toEqual([]);
  });
});

describe('link somente leitura — encode/decode', () => {
  test('roundtrip turma 6A preserva o retrato', async () => {
    const snap = montarSnapshotTurma({ config, registros, turma: '6A', geradoEm });
    const valor = await codificarSnapshotLeitura(snap);
    expect(valor).toMatch(/^v1\.[zp]\.[A-Za-z0-9_-]+\.[0-9a-f]{8}$/);
    const decodificado = await decodificarSnapshotLeitura(valor);
    expect(decodificado.ok).toBe(true);
    if (decodificado.ok) expect(decodificado.snapshot).toEqual(snap);
  });

  test('roundtrip professor KÊNIA preserva acentos', async () => {
    const snap = montarSnapshotProfessor({
      config,
      registros,
      professor: 'CIE KÊNIA',
      geradoEm,
    });
    const valor = await codificarSnapshotLeitura(snap);
    const decodificado = await decodificarSnapshotLeitura(valor);
    expect(decodificado.ok).toBe(true);
    if (decodificado.ok) {
      expect(decodificado.snapshot).toEqual(snap);
      expect(decodificado.snapshot.alvo).toBe('CIE KÊNIA');
    }
  });

  test('URL completa: hash de leitura, sem query antiga', async () => {
    const snap = montarSnapshotTurma({ config, registros, turma: '6A', geradoEm });
    const valor = await codificarSnapshotLeitura(snap);
    const url = construirUrlLeitura(`${BASE}?tab=grade#outro`, valor);
    expect(url).toBe(`${BASE}#leitura=${valor}`);
    expect(extrairValorLeitura(new URL(url).hash)).toBe(valor);
  });

  test('hash sem leitura é abertura normal (null)', () => {
    expect(extrairValorLeitura('')).toBeNull();
    expect(extrairValorLeitura('#')).toBeNull();
    expect(extrairValorLeitura('#tab=grade')).toBeNull();
    expect(extrairValorLeitura('#leitura=abc')).toBe('abc');
  });
});

describe('link somente leitura — entrada malformada não quebra', () => {
  test('lixo, truncado, adulterado e versão errada viram erro tratado', async () => {
    const snap = montarSnapshotTurma({ config, registros, turma: '6A', geradoEm });
    const valor = await codificarSnapshotLeitura(snap);
    const casos = [
      '',
      'abc',
      'v1.z.!!!.00000000',
      'v2.z.aaaa.00000000',
      'v1.x.aaaa.00000000',
      valor.slice(0, valor.length - 12), // truncado na cópia
      valor.replace(/.$/, valor.endsWith('0') ? '1' : '0'), // CRC adulterado
      `v1.p.${'A'.repeat(20000)}.00000000`, // grande demais
      'v1.p.W10.00000000', // JSON válido, formato errado + CRC errado
    ];
    for (const caso of casos) {
      const resultado = await decodificarSnapshotLeitura(caso);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) expect(resultado.erro).toContain('link');
    }
  });

  test('payload estruturalmente inválido com CRC certo é rejeitado', async () => {
    // Monta à mão um v1.p com JSON fora do formato, CRC correto.
    const { crc32Hex } = await import('../src/utils/linkSomenteLeitura');
    const json = JSON.stringify([1, 0, '6A']);
    const bytes = new TextEncoder().encode(json);
    const b64 = Buffer.from(bytes)
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    const resultado = await decodificarSnapshotLeitura(
      `v1.p.${b64}.${crc32Hex(bytes)}`
    );
    expect(resultado.ok).toBe(false);
  });

  test('célula fora da grade (índice inválido) é rejeitada', async () => {
    const { crc32Hex } = await import('../src/utils/linkSomenteLeitura');
    const payload = [
      1, 0, '6A', 'EMPMC', 2026, geradoEm.toISOString(),
      [['Segunda-feira', 'Segunda']],
      [['1°', '07:00', '07:50']],
      [[9, 0, 'MAT FULANO', '', '']], // dia 9 não existe
    ];
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    const b64 = Buffer.from(bytes)
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    const resultado = await decodificarSnapshotLeitura(
      `v1.p.${b64}.${crc32Hex(bytes)}`
    );
    expect(resultado.ok).toBe(false);
  });
});

describe('link somente leitura — tamanho (validação EMPMC)', () => {
  test('links reais 6A e KÊNIA cabem folgados no limite', async () => {
    const turma = montarSnapshotTurma({ config, registros, turma: '6A', geradoEm });
    const prof = montarSnapshotProfessor({
      config,
      registros,
      professor: 'CIE KÊNIA',
      geradoEm,
    });
    const urlTurma = construirUrlLeitura(BASE, await codificarSnapshotLeitura(turma));
    const urlProf = construirUrlLeitura(BASE, await codificarSnapshotLeitura(prof));
    // Registro da validação (aparece no relatório do teste).
    console.log(
      `EMPMC link turma 6A: ${turma.celulas.length} aulas, URL ${urlTurma.length} caracteres`
    );
    console.log(
      `EMPMC link professor KÊNIA: ${prof.celulas.length} aulas, URL ${urlProf.length} caracteres`
    );
    expect(avaliarTamanhoUrl(urlTurma).excede).toBe(false);
    expect(avaliarTamanhoUrl(urlProf).excede).toBe(false);
    expect(urlTurma.length).toBeLessThan(LIMITE_URL_LEITURA);
    expect(urlProf.length).toBeLessThan(LIMITE_URL_LEITURA);
  });

  test('avaliação de tamanho: ok, longo e excede', () => {
    expect(avaliarTamanhoUrl('x'.repeat(500))).toMatchObject({
      excede: false,
      longo: false,
    });
    expect(avaliarTamanhoUrl('x'.repeat(3000))).toMatchObject({
      excede: false,
      longo: true,
    });
    expect(avaliarTamanhoUrl('x'.repeat(LIMITE_URL_LEITURA + 1))).toMatchObject({
      excede: true,
      limite: LIMITE_URL_LEITURA,
    });
  });
});
