import { ClimaLocal } from '../types/schedule';

/**
 * Clima do Modo Quadro via Open-Meteo (gratuita, sem chave):
 * GET https://api.open-meteo.com/v1/forecast?latitude=..&longitude=..
 *     &current=temperature_2m,weather_code
 *     &daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max
 *     &timezone=auto&forecast_days=1
 * Resposta: { current: { temperature_2m, weather_code, time },
 *             daily: { temperature_2m_max: [..], temperature_2m_min: [..],
 *                      precipitation_probability_max: [..] } }
 * Em erro a API responde { error: true, reason: '...' }.
 *
 * Busca de cidade: GET https://geocoding-api.open-meteo.com/v1/search
 *   ?name=..&count=5&language=pt&format=json
 * Resposta: { results: [{ name, latitude, longitude, admin1, country }] }
 *
 * Qualquer falha lança Error em pt-BR; quem chama mantém o último clima
 * exibido (ou esconde) sem quebrar o quadro.
 */

export const CLIMA_LOCAL_PADRAO: ClimaLocal = {
  cidade: 'Belo Horizonte',
  latitude: -19.9167,
  longitude: -43.9345,
};

export type IconeClima =
  | 'sol'
  | 'sol-nuvem'
  | 'nublado'
  | 'neblina'
  | 'chuvisco'
  | 'chuva'
  | 'neve'
  | 'temporal';

export interface CondicaoClima {
  texto: string;
  icone: IconeClima;
}

/** Códigos WMO da Open-Meteo traduzidos para texto curto em pt-BR. */
export function condicaoDoCodigo(codigo: number): CondicaoClima {
  if (codigo === 0) return { texto: 'Céu limpo', icone: 'sol' };
  if (codigo === 1) return { texto: 'Predominantemente limpo', icone: 'sol' };
  if (codigo === 2) return { texto: 'Parcialmente nublado', icone: 'sol-nuvem' };
  if (codigo === 3) return { texto: 'Nublado', icone: 'nublado' };
  if (codigo === 45 || codigo === 48) return { texto: 'Neblina', icone: 'neblina' };
  if (codigo >= 51 && codigo <= 57) return { texto: 'Chuvisco', icone: 'chuvisco' };
  if ((codigo >= 61 && codigo <= 67) || (codigo >= 80 && codigo <= 82)) {
    return { texto: codigo === 65 || codigo === 82 ? 'Chuva forte' : 'Chuva', icone: 'chuva' };
  }
  if ((codigo >= 71 && codigo <= 77) || codigo === 85 || codigo === 86) {
    return { texto: 'Neve', icone: 'neve' };
  }
  if (codigo >= 95 && codigo <= 99) return { texto: 'Temporal', icone: 'temporal' };
  return { texto: 'Tempo instável', icone: 'nublado' };
}

export interface ClimaQuadro {
  temperaturaAtual: number;
  condicao: CondicaoClima;
  minima: number | null;
  maxima: number | null;
  chanceChuva: number | null;
  cidade: string;
}

function numeroOuNull(valor: unknown): number | null {
  return typeof valor === 'number' && Number.isFinite(valor) ? valor : null;
}

function primeiroNumero(valor: unknown): number | null {
  if (!Array.isArray(valor)) return null;
  return numeroOuNull(valor[0]);
}

/**
 * Valida e converte a resposta da Open-Meteo. Resposta de erro da API ou
 * fora do formato esperado lança Error em pt-BR.
 */
export function parseRespostaClima(payload: unknown, cidade: string): ClimaQuadro {
  const obj =
    payload && typeof payload === 'object'
      ? (payload as Record<string, unknown>)
      : null;
  if (!obj || obj.error === true) {
    throw new Error(
      'O serviço de clima respondeu com erro. O quadro continua sem o clima por enquanto.'
    );
  }
  const current =
    obj.current && typeof obj.current === 'object'
      ? (obj.current as Record<string, unknown>)
      : {};
  const daily =
    obj.daily && typeof obj.daily === 'object'
      ? (obj.daily as Record<string, unknown>)
      : {};
  const temperaturaAtual = numeroOuNull(current.temperature_2m);
  const codigo = numeroOuNull(current.weather_code);
  if (temperaturaAtual === null || codigo === null) {
    throw new Error(
      'O serviço de clima respondeu num formato inesperado. O quadro continua sem o clima por enquanto.'
    );
  }
  return {
    temperaturaAtual,
    condicao: condicaoDoCodigo(codigo),
    minima: primeiroNumero(daily.temperature_2m_min),
    maxima: primeiroNumero(daily.temperature_2m_max),
    chanceChuva: primeiroNumero(daily.precipitation_probability_max),
    cidade,
  };
}

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

async function buscarJson(url: string, fetchFn: FetchFn): Promise<unknown> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Sem conexão com a internet para buscar o clima.');
  }
  let resposta: Response;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    resposta = await fetchFn(url, { signal: controller.signal });
  } catch {
    throw new Error('Não foi possível falar com o serviço de clima.');
  } finally {
    clearTimeout(timeout);
  }
  let payload: unknown;
  try {
    payload = await resposta.json();
  } catch {
    throw new Error('O serviço de clima respondeu num formato inesperado.');
  }
  if (!resposta.ok) {
    const obj =
      payload && typeof payload === 'object'
        ? (payload as Record<string, unknown>)
        : null;
    if (obj && obj.error === true) return payload; // parse trata a mensagem
    throw new Error(`O serviço de clima respondeu com erro (HTTP ${resposta.status}).`);
  }
  return payload;
}

/** Busca o clima atual + previsão do dia para o local da escola. */
export async function buscarClima(
  local: ClimaLocal,
  fetchFn: FetchFn = (url, init) => fetch(url, init)
): Promise<ClimaQuadro> {
  const params = new URLSearchParams({
    latitude: String(local.latitude),
    longitude: String(local.longitude),
    current: 'temperature_2m,weather_code',
    daily:
      'temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    timezone: 'auto',
    forecast_days: '1',
  });
  const payload = await buscarJson(
    `https://api.open-meteo.com/v1/forecast?${params.toString()}`,
    fetchFn
  );
  return parseRespostaClima(payload, local.cidade);
}

export interface CidadeEncontrada extends ClimaLocal {
  /** Ex.: "Minas Gerais · Brasil" para desambiguar homônimas. */
  detalhe: string;
}

/** Converte a resposta do geocoding da Open-Meteo em opções de cidade. */
export function parseRespostaCidades(payload: unknown): CidadeEncontrada[] {
  const obj =
    payload && typeof payload === 'object'
      ? (payload as Record<string, unknown>)
      : null;
  const results = obj && Array.isArray(obj.results) ? obj.results : [];
  const cidades: CidadeEncontrada[] = [];
  for (const item of results) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const nome = typeof r.name === 'string' ? r.name.trim() : '';
    const latitude = numeroOuNull(r.latitude);
    const longitude = numeroOuNull(r.longitude);
    if (!nome || latitude === null || longitude === null) continue;
    const partes = [r.admin1, r.country]
      .filter((p): p is string => typeof p === 'string' && Boolean(p.trim()))
      .map((p) => p.trim());
    cidades.push({
      cidade: nome,
      latitude,
      longitude,
      detalhe: partes.join(' · '),
    });
  }
  return cidades;
}

/** Busca cidades pelo nome para configurar o clima da escola. */
export async function buscarCidades(
  nome: string,
  fetchFn: FetchFn = (url, init) => fetch(url, init)
): Promise<CidadeEncontrada[]> {
  const termo = nome.trim();
  if (termo.length < 2) {
    throw new Error('Digite pelo menos 2 letras do nome da cidade.');
  }
  const params = new URLSearchParams({
    name: termo,
    count: '5',
    language: 'pt',
    format: 'json',
  });
  const payload = await buscarJson(
    `https://geocoding-api.open-meteo.com/v1/search?${params.toString()}`,
    fetchFn
  );
  return parseRespostaCidades(payload);
}
