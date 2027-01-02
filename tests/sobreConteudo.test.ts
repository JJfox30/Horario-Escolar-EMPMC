import { describe, expect, test } from 'bun:test';
import {
  filtrarGuia,
  GUIA_SECOES,
  TIMELINE_ATUALIZACOES,
} from '../src/data/sobreConteudo';

describe('guia da aba Sobre', () => {
  test('busca vazia devolve todas as seções', () => {
    expect(filtrarGuia('')).toEqual(GUIA_SECOES);
    expect(filtrarGuia('   ')).toEqual(GUIA_SECOES);
  });

  test('busca ignora acento e caixa', () => {
    const secoes = filtrarGuia('SUBSTITUICAO');
    expect(secoes.length).toBeGreaterThan(0);
    expect(
      secoes.some((s) =>
        s.itens.some((i) => i.titulo.toLowerCase().includes('substitui'))
      )
    ).toBe(true);
  });

  test('busca por item mantém só os itens que casam', () => {
    const secoes = filtrarGuia('troca assistida');
    expect(secoes).toHaveLength(1);
    expect(secoes[0].id).toBe('grade');
    expect(secoes[0].itens).toHaveLength(1);
  });

  test('busca sem resultado devolve lista vazia', () => {
    expect(filtrarGuia('xyz-inexistente')).toEqual([]);
  });

  test('toda seção tem itens com passos', () => {
    for (const secao of GUIA_SECOES) {
      expect(secao.itens.length).toBeGreaterThan(0);
      for (const item of secao.itens) {
        expect(item.paraQueServe.length).toBeGreaterThan(0);
        expect(item.passos.length).toBeGreaterThan(0);
      }
    }
  });
});

describe('timeline de atualizações', () => {
  test('mais recente primeiro, datas dd/mm/aaaa', () => {
    const datas = TIMELINE_ATUALIZACOES.map((a) => {
      expect(a.data).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
      const [d, m, ano] = a.data.split('/').map(Number);
      return new Date(ano, m - 1, d).getTime();
    });
    const ordenadas = [...datas].sort((a, b) => b - a);
    expect(datas).toEqual(ordenadas);
  });

  test('cobre os marcos de 01 e 02/01/2027 com os PRs', () => {
    const texto = TIMELINE_ATUALIZACOES.map(
      (a) => `${a.data} ${a.titulo} ${a.itens.join(' ')}`
    ).join('\n');
    expect(texto).toContain('02/01/2027');
    expect(texto).toContain('01/01/2027');
    for (const pr of ['#1', '#6', '#7', '#9', '#10', '#19']) {
      expect(texto).toContain(`PR ${pr}`);
    }
  });
});
