import { describe, expect, test } from 'bun:test';
import {
  buscarCidades,
  buscarClima,
  CLIMA_LOCAL_PADRAO,
  condicaoDoCodigo,
  parseRespostaCidades,
  parseRespostaClima,
} from '../src/utils/climaOpenMeteo';
import { sanitizeEscolaConfig } from '../src/utils/escolaConfig';

const respostaClima = {
  latitude: -19.92,
  longitude: -43.94,
  timezone: 'America/Sao_Paulo',
  current: { time: '2027-02-11T07:20', temperature_2m: 24.6, weather_code: 2 },
  daily: {
    time: ['2027-02-11'],
    temperature_2m_max: [31.2],
    temperature_2m_min: [19.8],
    precipitation_probability_max: [40],
  },
};

function fetchSimulado(payload: unknown, ok = true, status = 200) {
  return async () =>
    ({
      ok,
      status,
      json: async () => payload,
    }) as Response;
}

describe('condicaoDoCodigo (WMO)', () => {
  test('mapeia códigos principais para texto e ícone', () => {
    expect(condicaoDoCodigo(0)).toEqual({ texto: 'Céu limpo', icone: 'sol' });
    expect(condicaoDoCodigo(2).icone).toBe('sol-nuvem');
    expect(condicaoDoCodigo(3).texto).toBe('Nublado');
    expect(condicaoDoCodigo(45).icone).toBe('neblina');
    expect(condicaoDoCodigo(51).icone).toBe('chuvisco');
    expect(condicaoDoCodigo(61).texto).toBe('Chuva');
    expect(condicaoDoCodigo(65).texto).toBe('Chuva forte');
    expect(condicaoDoCodigo(95).icone).toBe('temporal');
    expect(condicaoDoCodigo(999).texto).toBe('Tempo instável');
  });
});

describe('parseRespostaClima', () => {
  test('converte resposta válida', () => {
    const clima = parseRespostaClima(respostaClima, 'Belo Horizonte');
    expect(clima.temperaturaAtual).toBe(24.6);
    expect(clima.condicao.texto).toBe('Parcialmente nublado');
    expect(clima.minima).toBe(19.8);
    expect(clima.maxima).toBe(31.2);
    expect(clima.chanceChuva).toBe(40);
    expect(clima.cidade).toBe('Belo Horizonte');
  });

  test('sem previsão diária, mínima/máxima/chuva ficam null', () => {
    const clima = parseRespostaClima(
      { current: { temperature_2m: 20, weather_code: 0 } },
      'Belo Horizonte'
    );
    expect(clima.minima).toBeNull();
    expect(clima.maxima).toBeNull();
    expect(clima.chanceChuva).toBeNull();
  });

  test('resposta de erro da API lança mensagem em pt-BR', () => {
    expect(() =>
      parseRespostaClima(
        { error: true, reason: 'Daily API request limit exceeded.' },
        'Belo Horizonte'
      )
    ).toThrow(/clima/);
  });

  test('formato inesperado lança erro', () => {
    expect(() => parseRespostaClima(null, 'BH')).toThrow();
    expect(() => parseRespostaClima({ current: {} }, 'BH')).toThrow();
  });
});

describe('buscarClima', () => {
  test('monta a URL com coordenadas e devolve o clima', async () => {
    let urlChamada = '';
    const clima = await buscarClima(CLIMA_LOCAL_PADRAO, async (url) => {
      urlChamada = url;
      return {
        ok: true,
        status: 200,
        json: async () => respostaClima,
      } as Response;
    });
    expect(urlChamada).toContain('api.open-meteo.com/v1/forecast');
    expect(urlChamada).toContain('latitude=-19.9167');
    expect(clima.temperaturaAtual).toBe(24.6);
  });

  test('erro de rede lança mensagem em pt-BR', async () => {
    await expect(
      buscarClima(CLIMA_LOCAL_PADRAO, async () => {
        throw new Error('network down');
      })
    ).rejects.toThrow(/clima/);
  });

  test('HTTP de erro com payload da API vira mensagem amigável', async () => {
    await expect(
      buscarClima(
        CLIMA_LOCAL_PADRAO,
        fetchSimulado({ error: true, reason: 'limite' }, false, 429)
      )
    ).rejects.toThrow(/clima/);
  });
});

describe('buscarCidades / parseRespostaCidades', () => {
  test('converte resultados do geocoding com detalhe', () => {
    const cidades = parseRespostaCidades({
      results: [
        {
          name: 'Belo Horizonte',
          latitude: -19.92083,
          longitude: -43.93778,
          admin1: 'Minas Gerais',
          country: 'Brasil',
        },
        { name: 'Sem Coordenada' },
      ],
    });
    expect(cidades).toHaveLength(1);
    expect(cidades[0].cidade).toBe('Belo Horizonte');
    expect(cidades[0].detalhe).toBe('Minas Gerais · Brasil');
  });

  test('sem resultados devolve lista vazia', async () => {
    const cidades = await buscarCidades('xyzabc', fetchSimulado({}));
    expect(cidades).toEqual([]);
  });

  test('nome curto demais é recusado sem chamar a API', async () => {
    await expect(buscarCidades('a', fetchSimulado({}))).rejects.toThrow(
      /2 letras/
    );
  });
});

describe('climaLocal na configuração da escola', () => {
  test('config antiga sem climaLocal ganha Belo Horizonte', () => {
    const config = sanitizeEscolaConfig({ nomeEscola: 'EMTC', anoLetivo: 2027 });
    expect(config.climaLocal).toEqual(CLIMA_LOCAL_PADRAO);
  });

  test('cidade válida é preservada; inválida volta ao padrão', () => {
    const valida = sanitizeEscolaConfig({
      climaLocal: { cidade: 'Contagem', latitude: -19.93, longitude: -44.05 },
    });
    expect(valida.climaLocal?.cidade).toBe('Contagem');
    const invalida = sanitizeEscolaConfig({
      climaLocal: { cidade: 'X', latitude: 999, longitude: 0 },
    });
    expect(invalida.climaLocal).toEqual(CLIMA_LOCAL_PADRAO);
  });
});
