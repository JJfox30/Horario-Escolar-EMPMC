import { FeriadoItem } from '../types/schedule';

/**
 * Importação de feriados nacionais via BrasilAPI (gratuita, sem chave):
 * GET https://brasilapi.com.br/api/feriados/v1/{ano}
 * Resposta: [{ date: '2027-01-01', name: 'Confraternização mundial',
 *              type: 'national', weekday: 'sexta-feira' }, ...]
 *
 * A importação segue o padrão da migração do calendário 2027
 * (mergeCalendarioEscolar2027): nunca apaga nem sobrescreve cadastro da
 * escola; em data repetida, junta as descrições com ' · ' e mantém o tipo
 * que bloqueia aula. Na prévia, data já cadastrada vem desmarcada — só
 * entra se o usuário marcar, e aí a descrição é mesclada.
 */

export interface FeriadoNacional {
  /** Data no formato do calendário da escola: dd/MM/yyyy. */
  dataBR: string;
  nome: string;
}

export type SituacaoFeriadoImportado =
  | 'novo'
  | 'ja-cadastrado'
  | 'mesma-data';

export interface ItemPreviaFeriados {
  feriado: FeriadoNacional;
  situacao: SituacaoFeriadoImportado;
  /** Item já cadastrado na mesma data, quando houver. */
  existente?: FeriadoItem;
  /** Marcado por padrão na prévia: só os novos. */
  selecionadoPadrao: boolean;
}

const tipoPriority: Record<string, number> = {
  marco: 1,
  condicional: 2,
  feriado: 3,
  recesso: 4,
};

function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

/** '2027-02-09' -> '09/02/2027'; null se a data não for válida. */
export function dataIsoParaBR(iso: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return null;
  const [, ano, mes, dia] = match;
  const data = new Date(Number(ano), Number(mes) - 1, Number(dia));
  if (
    data.getFullYear() !== Number(ano) ||
    data.getMonth() !== Number(mes) - 1 ||
    data.getDate() !== Number(dia)
  ) {
    return null;
  }
  return `${dia}/${mes}/${ano}`;
}

/**
 * Valida e converte a resposta da BrasilAPI. Itens inválidos ou de outro
 * tipo que não nacional são ignorados; feriados na mesma data têm os nomes
 * juntados. Resposta fora do formato esperado lança erro em pt-BR.
 */
export function parseRespostaBrasilApi(payload: unknown): FeriadoNacional[] {
  if (!Array.isArray(payload)) {
    throw new Error(
      'A BrasilAPI respondeu num formato inesperado. Nada foi alterado; tente de novo mais tarde.'
    );
  }
  const porData = new Map<string, FeriadoNacional>();
  for (const item of payload) {
    if (!item || typeof item !== 'object') continue;
    const { date, name, type } = item as Record<string, unknown>;
    if (typeof date !== 'string' || typeof name !== 'string') continue;
    if (typeof type === 'string' && type !== 'national') continue;
    const dataBR = dataIsoParaBR(date);
    const nome = name.trim();
    if (!dataBR || !nome) continue;
    const existente = porData.get(dataBR);
    if (!existente) {
      porData.set(dataBR, { dataBR, nome });
    } else if (!normalizar(existente.nome).includes(normalizar(nome))) {
      existente.nome = `${existente.nome} · ${nome}`;
    }
  }
  return Array.from(porData.values()).sort((a, b) => {
    const [ad, am, ay] = a.dataBR.split('/').map(Number);
    const [bd, bm, by] = b.dataBR.split('/').map(Number);
    return (
      new Date(ay, am - 1, ad).getTime() - new Date(by, bm - 1, bd).getTime()
    );
  });
}

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * Busca os feriados nacionais do ano na BrasilAPI. Qualquer falha (sem
 * conexão, API fora do ar, resposta inválida) lança Error com mensagem em
 * pt-BR — quem chama não altera nada nesse caso.
 */
export async function buscarFeriadosNacionais(
  ano: number,
  fetchFn: FetchFn = (url, init) => fetch(url, init)
): Promise<FeriadoNacional[]> {
  if (!Number.isInteger(ano) || ano < 2000 || ano > 2100) {
    throw new Error('Informe um ano válido entre 2000 e 2100.');
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error(
      'Você está sem conexão com a internet. Conecte-se e tente importar de novo — nada foi alterado.'
    );
  }
  let resposta: Response;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    resposta = await fetchFn(
      `https://brasilapi.com.br/api/feriados/v1/${ano}`,
      { signal: controller.signal }
    );
  } catch {
    throw new Error(
      'Não foi possível falar com a BrasilAPI (sem conexão ou serviço fora do ar). Nada foi alterado; tente de novo mais tarde.'
    );
  } finally {
    clearTimeout(timeout);
  }
  if (!resposta.ok) {
    throw new Error(
      `A BrasilAPI respondeu com erro (HTTP ${resposta.status}) ao buscar os feriados de ${ano}. Nada foi alterado; tente de novo mais tarde.`
    );
  }
  let payload: unknown;
  try {
    payload = await resposta.json();
  } catch {
    throw new Error(
      'A BrasilAPI respondeu num formato inesperado. Nada foi alterado; tente de novo mais tarde.'
    );
  }
  return parseRespostaBrasilApi(payload);
}

/**
 * Monta a prévia: marca cada feriado como novo, já cadastrado (mesma data
 * e descrição já contém o nome) ou mesma data (há outro item naquele dia,
 * ex.: recesso da SMED). Só os novos vêm marcados por padrão.
 */
export function montarPreviaFeriados(
  atuais: FeriadoItem[],
  feriados: FeriadoNacional[]
): ItemPreviaFeriados[] {
  const porData = new Map<string, FeriadoItem>();
  atuais.forEach((item) => porData.set(item.dataBR.trim(), item));
  return feriados.map((feriado) => {
    const existente = porData.get(feriado.dataBR);
    if (!existente) {
      return { feriado, situacao: 'novo', selecionadoPadrao: true };
    }
    const jaTemNome = normalizar(existente.descricao).includes(
      normalizar(feriado.nome)
    );
    return {
      feriado,
      situacao: jaTemNome ? 'ja-cadastrado' : 'mesma-data',
      existente,
      selecionadoPadrao: false,
    };
  });
}

/**
 * Aplica os feriados selecionados sem apagar nada: data nova entra como
 * tipo 'feriado'; data já cadastrada tem a descrição mesclada (padrão da
 * migração 2027) e mantém o tipo que bloqueia aula — recesso continua
 * recesso, marco/condicional viram feriado.
 */
export function aplicarImportacaoFeriados(
  atuais: FeriadoItem[],
  selecionados: FeriadoNacional[]
): FeriadoItem[] {
  const porData = new Map<string, FeriadoItem>();
  atuais.forEach((item) => {
    porData.set(item.dataBR.trim(), { ...item, dataBR: item.dataBR.trim() });
  });

  selecionados.forEach((feriado) => {
    const existente = porData.get(feriado.dataBR);
    if (!existente) {
      porData.set(feriado.dataBR, {
        id: `brasilapi-${feriado.dataBR.replaceAll('/', '-')}`,
        dataBR: feriado.dataBR,
        descricao: feriado.nome,
        tipo: 'feriado',
      });
      return;
    }
    const descricoes = existente.descricao
      .split(' · ')
      .map((parte) => parte.trim())
      .filter(Boolean);
    const jaTem = descricoes.some(
      (parte) => normalizar(parte) === normalizar(feriado.nome)
    );
    if (!jaTem && !normalizar(existente.descricao).includes(normalizar(feriado.nome))) {
      descricoes.push(feriado.nome);
    }
    const tipoExistente = existente.tipo || 'feriado';
    porData.set(feriado.dataBR, {
      ...existente,
      descricao: descricoes.join(' · '),
      tipo:
        (tipoPriority['feriado'] || 0) > (tipoPriority[tipoExistente] || 0)
          ? 'feriado'
          : tipoExistente,
    });
  });

  return Array.from(porData.values()).sort((a, b) => {
    const [ad, am, ay] = a.dataBR.split('/').map(Number);
    const [bd, bm, by] = b.dataBR.split('/').map(Number);
    return (
      new Date(ay, am - 1, ad).getTime() - new Date(by, bm - 1, bd).getTime()
    );
  });
}
