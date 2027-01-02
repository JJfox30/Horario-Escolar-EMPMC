import { describe, expect, test } from 'bun:test';
import { FeriadoItem } from '../src/types/schedule';
import {
  aplicarImportacaoFeriados,
  buscarFeriadosNacionais,
  montarPreviaFeriados,
  parseRespostaBrasilApi,
} from '../src/utils/feriadosBrasilApi';

// Resposta simulada no formato real da BrasilAPI (conferido em 02/01/2027
// em GET https://brasilapi.com.br/api/feriados/v1/2027). Sem rede no teste.
const RESPOSTA_2027 = [
  {
    date: '2027-01-01',
    name: 'Confraternização mundial',
    type: 'national',
    weekday: 'sexta-feira',
  },
  {
    date: '2027-02-08',
    name: 'Carnaval',
    type: 'national',
    weekday: 'segunda-feira',
  },
  {
    date: '2027-02-09',
    name: 'Carnaval',
    type: 'national',
    weekday: 'terça-feira',
  },
  {
    date: '2027-09-07',
    name: 'Independência do Brasil',
    type: 'national',
    weekday: 'terça-feira',
  },
  {
    date: '2027-12-25',
    name: 'Natal',
    type: 'national',
    weekday: 'sábado',
  },
];

const CALENDARIO_ATUAL: FeriadoItem[] = [
  // Mesma data, descrição já contém o nome da API.
  { id: 'f-natal', dataBR: '25/12/2027', descricao: 'Natal', tipo: 'feriado' },
  // Mesma data, outro tipo/descrição (recesso SMED).
  {
    id: 'cal2027-recesso-fevereiro',
    dataBR: '08/02/2027',
    descricao: 'Recesso escolar',
    tipo: 'recesso',
  },
  // Mesma data, nome parecido mas diferente do da API.
  {
    id: 'f-indep',
    dataBR: '07/09/2027',
    descricao: 'Independência',
    tipo: 'feriado',
  },
  // Data da escola que a API não traz: nunca pode sumir.
  {
    id: 'cal2027-inicio',
    dataBR: '11/02/2027',
    descricao: 'Início do ano letivo de 2027',
    tipo: 'marco',
  },
];

describe('parse da resposta da BrasilAPI', () => {
  test('converte date/name/type para dataBR/nome, ordenado', () => {
    const feriados = parseRespostaBrasilApi(RESPOSTA_2027);
    expect(feriados).toEqual([
      { dataBR: '01/01/2027', nome: 'Confraternização mundial' },
      { dataBR: '08/02/2027', nome: 'Carnaval' },
      { dataBR: '09/02/2027', nome: 'Carnaval' },
      { dataBR: '07/09/2027', nome: 'Independência do Brasil' },
      { dataBR: '25/12/2027', nome: 'Natal' },
    ]);
  });

  test('ano sem feriados devolve lista vazia', () => {
    expect(parseRespostaBrasilApi([])).toEqual([]);
  });

  test('ignora item inválido, de outro tipo e data impossível', () => {
    const feriados = parseRespostaBrasilApi([
      { date: '2027-02-30', name: 'Data impossível', type: 'national' },
      { date: '2027-06-24', name: 'São João', type: 'state' },
      { date: 'sem-data', name: 'Quebrado', type: 'national' },
      { name: 'Sem data', type: 'national' },
      null,
      'lixo',
      { date: '2027-05-01', name: 'Dia do trabalho', type: 'national' },
    ]);
    expect(feriados).toEqual([
      { dataBR: '01/05/2027', nome: 'Dia do trabalho' },
    ]);
  });

  test('dois feriados na mesma data juntam os nomes', () => {
    const feriados = parseRespostaBrasilApi([
      { date: '2027-11-20', name: 'Dia da consciência negra', type: 'national' },
      { date: '2027-11-20', name: 'Outro feriado', type: 'national' },
    ]);
    expect(feriados).toEqual([
      {
        dataBR: '20/11/2027',
        nome: 'Dia da consciência negra · Outro feriado',
      },
    ]);
  });

  test('resposta fora do formato lança erro em pt-BR', () => {
    expect(() => parseRespostaBrasilApi({ erro: true })).toThrow(
      'formato inesperado'
    );
    expect(() => parseRespostaBrasilApi(null)).toThrow('Nada foi alterado');
  });
});

describe('prévia de importação', () => {
  const previa = montarPreviaFeriados(
    CALENDARIO_ATUAL,
    parseRespostaBrasilApi(RESPOSTA_2027)
  );
  const porData = (dataBR: string) =>
    previa.find((item) => item.feriado.dataBR === dataBR)!;

  test('feriado novo vem marcado por padrão', () => {
    expect(porData('01/01/2027').situacao).toBe('novo');
    expect(porData('01/01/2027').selecionadoPadrao).toBe(true);
    expect(porData('09/02/2027').situacao).toBe('novo');
  });

  test('já cadastrado (mesma data e nome) vem desmarcado', () => {
    expect(porData('25/12/2027').situacao).toBe('ja-cadastrado');
    expect(porData('25/12/2027').selecionadoPadrao).toBe(false);
    expect(porData('25/12/2027').existente?.descricao).toBe('Natal');
  });

  test('mesma data com outro tipo/descrição vem desmarcado e mostra o existente', () => {
    const carnaval = porData('08/02/2027');
    expect(carnaval.situacao).toBe('mesma-data');
    expect(carnaval.selecionadoPadrao).toBe(false);
    expect(carnaval.existente).toMatchObject({
      descricao: 'Recesso escolar',
      tipo: 'recesso',
    });
    expect(porData('07/09/2027').situacao).toBe('mesma-data');
  });
});

describe('aplicar importação', () => {
  test('importa só os novos por padrão, sem duplicar nem apagar', () => {
    const previa = montarPreviaFeriados(
      CALENDARIO_ATUAL,
      parseRespostaBrasilApi(RESPOSTA_2027)
    );
    const selecionados = previa
      .filter((item) => item.selecionadoPadrao)
      .map((item) => item.feriado);
    const resultado = aplicarImportacaoFeriados(
      CALENDARIO_ATUAL,
      selecionados
    );

    // 4 atuais + 2 novos (01/01 e 09/02); nenhuma data repetida.
    expect(resultado).toHaveLength(6);
    expect(new Set(resultado.map((f) => f.dataBR)).size).toBe(6);
    expect(
      resultado.find((f) => f.dataBR === '01/01/2027')
    ).toMatchObject({
      descricao: 'Confraternização mundial',
      tipo: 'feriado',
    });
    // Recesso SMED intocado e marco preservado.
    expect(resultado.find((f) => f.dataBR === '08/02/2027')).toMatchObject({
      descricao: 'Recesso escolar',
      tipo: 'recesso',
    });
    expect(resultado.find((f) => f.dataBR === '11/02/2027')?.tipo).toBe(
      'marco'
    );
  });

  test('mesma data marcada mescla a descrição e mantém o recesso', () => {
    const resultado = aplicarImportacaoFeriados(CALENDARIO_ATUAL, [
      { dataBR: '08/02/2027', nome: 'Carnaval' },
    ]);
    const item = resultado.find((f) => f.dataBR === '08/02/2027')!;
    expect(item.descricao).toBe('Recesso escolar · Carnaval');
    expect(item.tipo).toBe('recesso');
    expect(item.id).toBe('cal2027-recesso-fevereiro');
    expect(resultado).toHaveLength(CALENDARIO_ATUAL.length);
  });

  test('mesma data em marco vira feriado ao mesclar', () => {
    const resultado = aplicarImportacaoFeriados(CALENDARIO_ATUAL, [
      { dataBR: '11/02/2027', nome: 'Feriado qualquer' },
    ]);
    const item = resultado.find((f) => f.dataBR === '11/02/2027')!;
    expect(item.descricao).toBe(
      'Início do ano letivo de 2027 · Feriado qualquer'
    );
    expect(item.tipo).toBe('feriado');
  });

  test('reimportar o mesmo feriado não duplica descrição', () => {
    const uma = aplicarImportacaoFeriados(CALENDARIO_ATUAL, [
      { dataBR: '25/12/2027', nome: 'Natal' },
      { dataBR: '08/02/2027', nome: 'Carnaval' },
    ]);
    const duas = aplicarImportacaoFeriados(uma, [
      { dataBR: '25/12/2027', nome: 'Natal' },
      { dataBR: '08/02/2027', nome: 'Carnaval' },
    ]);
    expect(duas).toEqual(uma);
  });
});

describe('busca na BrasilAPI (fetch simulado)', () => {
  const respostaOk = (payload: unknown) =>
    Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve(payload),
    } as Response);

  test('busca o ano pedido na URL certa e devolve os feriados', async () => {
    const urls: string[] = [];
    const feriados = await buscarFeriadosNacionais(2027, (url) => {
      urls.push(url);
      return respostaOk(RESPOSTA_2027);
    });
    expect(urls).toEqual(['https://brasilapi.com.br/api/feriados/v1/2027']);
    expect(feriados).toHaveLength(5);
  });

  test('ano sem feriados devolve lista vazia', async () => {
    const feriados = await buscarFeriadosNacionais(2028, () =>
      respostaOk([])
    );
    expect(feriados).toEqual([]);
  });

  test('erro de rede vira mensagem clara em pt-BR', async () => {
    await expect(
      buscarFeriadosNacionais(2027, () =>
        Promise.reject(new TypeError('Failed to fetch'))
      )
    ).rejects.toThrow('Não foi possível falar com a BrasilAPI');
  });

  test('HTTP de erro vira mensagem com o status', async () => {
    await expect(
      buscarFeriadosNacionais(2027, () =>
        Promise.resolve({
          ok: false,
          status: 500,
          json: () => Promise.resolve({}),
        } as Response)
      )
    ).rejects.toThrow('HTTP 500');
  });

  test('JSON inválido vira mensagem de formato inesperado', async () => {
    await expect(
      buscarFeriadosNacionais(2027, () =>
        Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.reject(new SyntaxError('bad json')),
        } as Response)
      )
    ).rejects.toThrow('formato inesperado');
  });

  test('ano inválido nem chama a API', async () => {
    let chamou = false;
    await expect(
      buscarFeriadosNacionais(1999, () => {
        chamou = true;
        return respostaOk([]);
      })
    ).rejects.toThrow('ano válido');
    expect(chamou).toBe(false);
  });
});
