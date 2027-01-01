import { FeriadoItem } from '../types/schedule';

const pad = (n: number) => String(n).padStart(2, '0');
const toBR = (date: Date) =>
  `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;

function weekdaysBetween(startISO: string, endISO: string): string[] {
  const [sy, sm, sd] = startISO.split('-').map(Number);
  const [ey, em, ed] = endISO.split('-').map(Number);
  const current = new Date(sy, sm - 1, sd);
  const end = new Date(ey, em - 1, ed);
  const dates: string[] = [];
  while (current <= end) {
    const day = current.getDay();
    if (day >= 1 && day <= 5) dates.push(toBR(current));
    current.setDate(current.getDate() + 1);
  }
  return dates;
}

function rangeItems(
  prefix: string,
  startISO: string,
  endISO: string,
  descricao: string,
  tipo: NonNullable<FeriadoItem['tipo']>
): FeriadoItem[] {
  return weekdaysBetween(startISO, endISO).map((dataBR) => ({
    id: `${prefix}-${dataBR.replaceAll('/', '-')}`,
    dataBR,
    descricao,
    tipo,
  }));
}

/**
 * Orientações do Calendário Escolar de 2027 da SMED/BH, enviadas em
 * 18/12/2026. As datas dos 7 sábados letivos não foram informadas no
 * e-mail, por isso não entram aqui.
 */
export const CALENDARIO_ESCOLAR_2027: FeriadoItem[] = [
  ...rangeItems(
    'cal2027-ferias-professores',
    '2027-01-04',
    '2027-02-05',
    'Férias coletivas dos professores',
    'recesso'
  ),
  ...rangeItems(
    'cal2027-recesso-fevereiro',
    '2027-02-08',
    '2027-02-10',
    'Recesso escolar',
    'recesso'
  ),
  {
    id: 'cal2027-inicio-ano-letivo',
    dataBR: '11/02/2027',
    descricao: 'Início do ano letivo de 2027',
    tipo: 'marco',
  },
  {
    id: 'cal2027-recesso-25-03',
    dataBR: '25/03/2027',
    descricao: 'Recesso escolar',
    tipo: 'recesso',
  },
  {
    id: 'cal2027-recesso-28-05',
    dataBR: '28/05/2027',
    descricao: 'Recesso escolar',
    tipo: 'recesso',
  },
  ...rangeItems(
    'cal2027-recesso-meio-ano',
    '2027-06-28',
    '2027-07-09',
    'Recesso escolar de meio de ano',
    'recesso'
  ),
  ...rangeItems(
    'cal2027-recesso-meio-ano-extensao',
    '2027-07-12',
    '2027-07-16',
    'Extensão do recesso de meio de ano (se aplicável à escola)',
    'condicional'
  ),
  {
    id: 'cal2027-recesso-06-09',
    dataBR: '06/09/2027',
    descricao: 'Recesso escolar',
    tipo: 'recesso',
  },
  ...rangeItems(
    'cal2027-recesso-outubro',
    '2027-10-11',
    '2027-10-15',
    'Recesso escolar',
    'recesso'
  ),
  {
    id: 'cal2027-recesso-01-11',
    dataBR: '01/11/2027',
    descricao: 'Recesso escolar',
    tipo: 'recesso',
  },
  {
    id: 'cal2027-encerramento-ano-letivo',
    dataBR: '21/12/2027',
    descricao: 'Encerramento do ano letivo de 2027',
    tipo: 'marco',
  },
];

export function isDataSemAula(item: FeriadoItem): boolean {
  return !item.tipo || item.tipo === 'feriado' || item.tipo === 'recesso';
}

const tipoPriority: Record<string, number> = {
  marco: 1,
  condicional: 2,
  feriado: 3,
  recesso: 4,
};

/**
 * Acrescenta o calendário de 2027 sem apagar cadastros da escola. Em data
 * repetida, junta as descrições e mantém o tipo que bloqueia aula quando
 * houver recesso/feriado.
 */
export function mergeCalendarioEscolar2027(
  atuais: FeriadoItem[]
): FeriadoItem[] {
  const byDate = new Map<string, FeriadoItem>();
  atuais.forEach((item) => {
    byDate.set(item.dataBR.trim(), { ...item, dataBR: item.dataBR.trim() });
  });

  CALENDARIO_ESCOLAR_2027.forEach((item) => {
    const existing = byDate.get(item.dataBR);
    if (!existing) {
      byDate.set(item.dataBR, { ...item });
      return;
    }
    const descricoes = existing.descricao
      .split(' · ')
      .map((part) => part.trim())
      .filter(Boolean);
    if (!descricoes.includes(item.descricao)) descricoes.push(item.descricao);
    const existingTipo = existing.tipo || 'feriado';
    const itemTipo = item.tipo || 'feriado';
    byDate.set(item.dataBR, {
      ...existing,
      descricao: descricoes.join(' · '),
      tipo:
        (tipoPriority[itemTipo] || 0) > (tipoPriority[existingTipo] || 0)
          ? itemTipo
          : existingTipo,
    });
  });

  return Array.from(byDate.values()).sort((a, b) => {
    const [ad, am, ay] = a.dataBR.split('/').map(Number);
    const [bd, bm, by] = b.dataBR.split('/').map(Number);
    return (
      new Date(ay, am - 1, ad).getTime() - new Date(by, bm - 1, bd).getTime()
    );
  });
}
