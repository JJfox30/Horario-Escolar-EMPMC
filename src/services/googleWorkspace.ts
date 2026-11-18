import { FeriadoItem, EmailEntry, RegistroAula } from '../types/schedule';
import {
  aggregateDados,
  buildCellText,
  buildRecurrenceForAula,
  buscarEmailProf,
  capitalize,
  DIA_CORES,
  getDiaNum,
  getHorarioAula,
  getLabelDia,
  hexParaColorId,
  normalizar,
  ORDEM_DIAS_PLAN,
} from '../utils/scheduleParser';

export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  return match ? match[1] : trimmed;
}

export interface SheetTabInfo {
  sheetId: number;
  title: string;
}

export interface SpreadsheetMetadata {
  title: string;
  sheets: string[];
  sheetInfos: SheetTabInfo[];
}

export async function fetchSpreadsheetMetadata(
  spreadsheetId: string,
  accessToken: string
): Promise<SpreadsheetMetadata> {
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?fields=properties.title,sheets.properties(sheetId,title)`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      err?.error?.message || `Erro ao acessar planilha (HTTP ${res.status})`
    );
  }
  const data = await res.json();
  const title = data?.properties?.title || 'Planilha Google';
  const sheetInfos: SheetTabInfo[] = (data?.sheets || [])
    .map((s: { properties?: { sheetId?: number; title?: string } }) => ({
      sheetId: Number(s.properties?.sheetId ?? 0),
      title: String(s.properties?.title || ''),
    }))
    .filter((s: SheetTabInfo) => Boolean(s.title));
  const sheets = sheetInfos.map((s) => s.title);
  return { title, sheets, sheetInfos };
}

export async function fetchSheetValues(
  spreadsheetId: string,
  sheetName: string,
  accessToken: string
): Promise<string[][]> {
  const encodedRange = encodeURIComponent(`'${sheetName}'`);
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodedRange}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      err?.error?.message || `Erro ao ler aba "${sheetName}" (HTTP ${res.status})`
    );
  }
  const data = await res.json();
  return (data.values || []) as string[][];
}

export function parseEmailSheetValues(values: string[][]): EmailEntry[] {
  if (!values.length) return [];
  const startIdx =
    values[0][1] && String(values[0][1]).includes('@') ? 0 : 1;
  const entries: EmailEntry[] = [];
  for (let i = startIdx; i < values.length; i++) {
    const nome = String(values[i]?.[0] || '').trim();
    const email = String(values[i]?.[1] || '').trim().toLowerCase();
    if (!nome || !email || !email.includes('@')) continue;
    entries.push({ nome, email });
  }
  return entries;
}

export function parseFeriadosSheetValues(values: string[][]): FeriadoItem[] {
  if (!values.length) return [];
  const list: FeriadoItem[] = [];
  values.forEach((row, idx) => {
    const rawDate = String(row[0] || '').trim();
    const desc = String(row[1] || '').trim();
    if (!rawDate) return;
    if (idx === 0 && normalizar(rawDate) === 'DATA') return;
    let dataBR = rawDate;
    if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
      const [y, m, d] = rawDate.split('-');
      dataBR = `${d}/${m}/${y}`;
    }
    if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(dataBR)) {
      const [d, m, y] = dataBR.split('/');
      dataBR = `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
      list.push({
        id: `sheet-feriado-${idx}`,
        dataBR,
        descricao: desc || 'Feriado',
      });
    }
  });
  return list;
}

function encodeBase64UrlUTF8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function encodeMimeHeaderUTF8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

export async function sendGmailHtmlMessage(
  accessToken: string,
  toEmail: string,
  subject: string,
  htmlBody: string
): Promise<void> {
  const mimeMessage = [
    `To: ${toEmail}`,
    `Subject: ${encodeMimeHeaderUTF8(subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    btoa(
      Array.from(new TextEncoder().encode(htmlBody), (b) =>
        String.fromCharCode(b)
      ).join('')
    ),
  ].join('\r\n');

  const raw = encodeBase64UrlUTF8(mimeMessage);

  const res = await fetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw }),
    }
  );

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      err?.error?.message || `Falha no envio Gmail (HTTP ${res.status})`
    );
  }
}

export async function createRecurringCalendarEvent(
  accessToken: string,
  params: {
    aula: RegistroAula;
    nomeProfessor: string;
    emailConvidado?: string;
    summary?: string;
    corHex: string;
    dataInicioISO: string;
    dataFimISO: string;
    feriadosSet: Record<string, boolean>;
  }
): Promise<{ id?: string; htmlLink?: string }> {
  const {
    aula,
    nomeProfessor,
    emailConvidado,
    summary,
    corHex,
    dataInicioISO,
    dataFimISO,
    feriadosSet,
  } = params;

  const diaNum = getDiaNum(aula.dia);
  const hor = getHorarioAula(aula.horario);
  if (!diaNum || hor.inicio === '--:--') {
    throw new Error('Dia da semana ou faixa horária inválida para criar evento.');
  }

  const rec = buildRecurrenceForAula(
    diaNum,
    hor.inicio,
    hor.fim,
    dataInicioISO,
    dataFimISO,
    feriadosSet
  );
  const label = getLabelDia(aula.dia);
  const nomeExibir = capitalize(nomeProfessor);
  const hasAttendee = Boolean(emailConvidado && emailConvidado.trim());

  const eventResource: Record<string, unknown> = {
    summary: summary || `Aula ${aula.horario} — ${aula.turma}`,
    description:
      `Professor/Disciplina: ${nomeExibir}\nTurma: ${aula.turma}` +
      (aula.salaRef ? `\nSala: ${aula.salaRef}` : '') +
      `\nDia: ${label}\nHorário: ${hor.inicio} - ${hor.fim}`,
    location: aula.salaRef || undefined,
    start: {
      dateTime: rec.startDateTime,
      timeZone: rec.tz,
    },
    end: {
      dateTime: rec.endDateTime,
      timeZone: rec.tz,
    },
    colorId: hexParaColorId(corHex),
    reminders: { useDefault: true },
    recurrence: rec.recurrence,
  };

  if (hasAttendee) {
    eventResource.attendees = [{ email: emailConvidado!.trim() }];
  }

  const endpoint = hasAttendee
    ? 'https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=all'
    : 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(eventResource),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      err?.error?.message || `Falha no Google Agenda (HTTP ${res.status})`
    );
  }

  const data = await res.json().catch(() => ({}));
  return {
    id: data?.id ? String(data.id) : undefined,
    htmlLink: data?.htmlLink ? String(data.htmlLink) : undefined,
  };
}

interface SheetsColor {
  red: number;
  green: number;
  blue: number;
}

function hexToSheetsColor(hex: string): SheetsColor {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.substring(0, 2), 16);
  const g = parseInt(clean.substring(2, 4), 16);
  const b = parseInt(clean.substring(4, 6), 16);
  return {
    red: (Number.isNaN(r) ? 26 : r) / 255,
    green: (Number.isNaN(g) ? 115 : g) / 255,
    blue: (Number.isNaN(b) ? 232 : b) / 255,
  };
}

function tintSheetsColor(color: SheetsColor, factor = 0.88): SheetsColor {
  return {
    red: color.red + (1 - color.red) * factor,
    green: color.green + (1 - color.green) * factor,
    blue: color.blue + (1 - color.blue) * factor,
  };
}

function makeThinBorder(color: SheetsColor, style: 'SOLID' | 'SOLID_MEDIUM' = 'SOLID') {
  return { style, color };
}

interface SheetBuildSpec {
  title: string;
  rowCount: number;
  columnCount: number;
  frozenRowCount: number;
  frozenColumnCount: number;
  rowData: { values: Record<string, unknown>[] }[];
  merges: {
    startRowIndex: number;
    endRowIndex: number;
    startColumnIndex: number;
    endColumnIndex: number;
  }[];
  rowHeights: number[];
  colWidths: number[];
}

function buildGradeSheetSpec(
  sheetTitle: string,
  registros: RegistroAula[],
  coresProf: Record<string, string>,
  includeEspeciais: boolean
): { spec: SheetBuildSpec; totalAulas: number } {
  const filtrados = includeEspeciais
    ? registros
    : registros.filter((r) => r.tipo !== 'especial');

  const dados = aggregateDados(filtrados);
  const { dias, horarios, turmas, cores } = dados;

  const mapa: Record<string, Record<string, Record<string, RegistroAula>>> = {};
  filtrados.forEach((r) => {
    const dk = r.dia.trim();
    const hk = r.horario.trim();
    const tk = r.turma.trim();
    if (!mapa[dk]) mapa[dk] = {};
    if (!mapa[dk][hk]) mapa[dk][hk] = {};
    mapa[dk][hk][tk] = r;
  });

  const getDiaIndex = (dia: string) => {
    const idx = ORDEM_DIAS_PLAN.findIndex((d) => normalizar(d) === normalizar(dia));
    return idx >= 0 ? idx % 5 : 0;
  };

  const borderMuted = makeThinBorder(hexToSheetsColor('#CBD5E1'), 'SOLID');
  const borderDayTop = makeThinBorder(hexToSheetsColor('#64748B'), 'SOLID_MEDIUM');
  const headerBg = hexToSheetsColor('#0F172A');
  const whiteColor = hexToSheetsColor('#FFFFFF');
  const emeraldBg = hexToSheetsColor('#ECFDF5');
  const emeraldText = hexToSheetsColor('#065F46');
  const emeraldSubText = hexToSheetsColor('#047857');
  const slateMuted = hexToSheetsColor('#94A3B8');
  const roomTextColor = hexToSheetsColor('#475569');

  const headers = ['Dia da Semana', 'Horário', 'Faixa Horária', ...turmas];
  const rowData: { values: Record<string, unknown>[] }[] = [];
  const rowHeights: number[] = [];
  const merges: SheetBuildSpec['merges'] = [];

  rowData.push({
    values: headers.map((label) => ({
      userEnteredValue: { stringValue: label },
      userEnteredFormat: {
        backgroundColor: headerBg,
        horizontalAlignment: 'CENTER',
        verticalAlignment: 'MIDDLE',
        wrapStrategy: 'WRAP',
        textFormat: {
          foregroundColor: whiteColor,
          fontSize: 10,
          bold: true,
        },
        borders: {
          top: borderMuted,
          bottom: borderDayTop,
          left: borderMuted,
          right: borderMuted,
        },
      },
    })),
  });
  rowHeights.push(36);

  dias.forEach((dia) => {
    const diaColor = DIA_CORES[getDiaIndex(dia)] || DIA_CORES[0];
    const diaBg = hexToSheetsColor(diaColor.bg);
    const diaFg = hexToSheetsColor(diaColor.text);
    const dayStartRow = rowData.length;

    horarios.forEach((hor, hIdx) => {
      const isFirstOfDay = hIdx === 0;
      const topBorder = isFirstOfDay ? borderDayTop : borderMuted;
      const timeSlot = getHorarioAula(hor);
      const faixaText =
        timeSlot.inicio !== '--:--' ? `${timeSlot.inicio}–${timeSlot.fim}` : '—';

      const cells: Record<string, unknown>[] = [];

      // Col 0: Dia da Semana (text only in top cell of merged vertical block)
      cells.push({
        userEnteredValue: isFirstOfDay ? { stringValue: dia } : undefined,
        userEnteredFormat: {
          backgroundColor: diaBg,
          horizontalAlignment: 'CENTER',
          verticalAlignment: 'MIDDLE',
          wrapStrategy: 'WRAP',
          textFormat: {
            foregroundColor: diaFg,
            fontSize: 10,
            bold: true,
          },
          borders: {
            top: topBorder,
            bottom: borderMuted,
            left: borderMuted,
            right: borderMuted,
          },
        },
      });

      // Col 1: Horário
      cells.push({
        userEnteredValue: { stringValue: hor },
        userEnteredFormat: {
          backgroundColor: emeraldBg,
          horizontalAlignment: 'CENTER',
          verticalAlignment: 'MIDDLE',
          textFormat: {
            foregroundColor: emeraldText,
            fontSize: 10,
            bold: true,
          },
          borders: {
            top: topBorder,
            bottom: borderMuted,
            left: borderMuted,
            right: borderMuted,
          },
        },
      });

      // Col 2: Faixa Horária
      cells.push({
        userEnteredValue: { stringValue: faixaText },
        userEnteredFormat: {
          backgroundColor: emeraldBg,
          horizontalAlignment: 'CENTER',
          verticalAlignment: 'MIDDLE',
          textFormat: {
            foregroundColor: emeraldSubText,
            fontSize: 9,
            bold: false,
          },
          borders: {
            top: topBorder,
            bottom: borderMuted,
            left: borderMuted,
            right: borderMuted,
          },
        },
      });

      // Cols 3+: Turmas
      turmas.forEach((turma) => {
        const entry = mapa[dia]?.[hor]?.[turma];
        if (!entry) {
          cells.push({
            userEnteredValue: { stringValue: '—' },
            userEnteredFormat: {
              backgroundColor: whiteColor,
              horizontalAlignment: 'CENTER',
              verticalAlignment: 'MIDDLE',
              textFormat: {
                foregroundColor: slateMuted,
                fontSize: 9,
              },
              borders: {
                top: topBorder,
                bottom: borderMuted,
                left: borderMuted,
                right: borderMuted,
              },
            },
          });
          return;
        }

        const cellText =
          entry.textoOriginal ||
          buildCellText(entry.professor, entry.salaRef, entry.tipo, entry.textoOriginal);

        let bgColor = hexToSheetsColor('#F1F5F9');
        let fgColor = hexToSheetsColor('#334155');

        if (entry.tipo === 'regular') {
          const profHex = coresProf[entry.professor] || cores[entry.professor] || '#1a73e8';
          fgColor = hexToSheetsColor(profHex);
          bgColor = tintSheetsColor(fgColor, 0.88);
        } else if (entry.tipo === 'acepate') {
          bgColor = hexToSheetsColor('#FCE7F3');
          fgColor = hexToSheetsColor('#9D174D');
        } else if (entry.tipo === 'substituicao') {
          bgColor = hexToSheetsColor('#FEE2E2');
          fgColor = hexToSheetsColor('#991B1B');
        }

        const parenIdx = entry.salaRef ? cellText.indexOf('(') : -1;
        const textFormatRuns =
          parenIdx > 0 && parenIdx < cellText.length
            ? [
                {
                  startIndex: 0,
                  format: {
                    foregroundColor: fgColor,
                    bold: true,
                    fontSize: 9,
                  },
                },
                {
                  startIndex: parenIdx,
                  format: {
                    foregroundColor: roomTextColor,
                    bold: false,
                    fontSize: 8,
                  },
                },
              ]
            : undefined;

        cells.push({
          userEnteredValue: { stringValue: cellText },
          ...(textFormatRuns ? { textFormatRuns } : {}),
          userEnteredFormat: {
            backgroundColor: bgColor,
            horizontalAlignment: 'CENTER',
            verticalAlignment: 'MIDDLE',
            wrapStrategy: 'WRAP',
            textFormat: {
              foregroundColor: fgColor,
              fontSize: 9,
              bold: true,
            },
            borders: {
              top: topBorder,
              bottom: borderMuted,
              left: borderMuted,
              right: borderMuted,
            },
          },
        });
      });

      rowData.push({ values: cells });
      rowHeights.push(48);
    });

    if (horarios.length > 1) {
      merges.push({
        startRowIndex: dayStartRow,
        endRowIndex: dayStartRow + horarios.length,
        startColumnIndex: 0,
        endColumnIndex: 1,
      });
    }
  });

  return {
    spec: {
      title: sheetTitle,
      rowCount: rowData.length,
      columnCount: headers.length,
      frozenRowCount: 1,
      frozenColumnCount: 3,
      rowData,
      merges,
      rowHeights,
      colWidths: [130, 72, 108, ...turmas.map(() => 185)],
    },
    totalAulas: filtrados.length,
  };
}

function buildResumoSheetSpec(
  sheetTitle: string,
  registros: RegistroAula[],
  coresProf: Record<string, string>,
  emailEntries: EmailEntry[]
): SheetBuildSpec {
  const emailMap: Record<string, string> = {};
  emailEntries.forEach((e) => {
    const k = normalizar(e.nome);
    if (k && e.email) emailMap[k] = e.email.trim().toLowerCase();
  });

  const stats: Record<
    string,
    {
      nomeOriginal: string;
      aulas: number;
      turmas: Set<string>;
      dias: Set<string>;
    }
  > = {};

  registros.forEach((r) => {
    if (r.tipo !== 'regular') return;
    if (!stats[r.professor]) {
      stats[r.professor] = {
        nomeOriginal: r.professor,
        aulas: 0,
        turmas: new Set(),
        dias: new Set(),
      };
    }
    stats[r.professor].aulas += 1;
    stats[r.professor].turmas.add(r.turma);
    stats[r.professor].dias.add(getLabelDia(r.dia));
  });

  const sortedProfs = Object.values(stats).sort((a, b) =>
    a.nomeOriginal.localeCompare(b.nomeOriginal)
  );

  const borderMuted = makeThinBorder(hexToSheetsColor('#CBD5E1'), 'SOLID');
  const headerBg = hexToSheetsColor('#0F172A');
  const whiteColor = hexToSheetsColor('#FFFFFF');
  const darkSlate = hexToSheetsColor('#0F172A');
  const mutedSlate = hexToSheetsColor('#475569');
  const totalBg = hexToSheetsColor('#F8FAFC');

  const headers = [
    'Disciplina / Professor',
    'Aulas Semanais',
    'Turmas Atendidas',
    'Dias de Aula',
    'Email Cadastrado',
  ];

  const rowData: { values: Record<string, unknown>[] }[] = [];
  const rowHeights: number[] = [];

  rowData.push({
    values: headers.map((h) => ({
      userEnteredValue: { stringValue: h },
      userEnteredFormat: {
        backgroundColor: headerBg,
        horizontalAlignment: 'CENTER',
        verticalAlignment: 'MIDDLE',
        textFormat: { foregroundColor: whiteColor, fontSize: 10, bold: true },
        borders: { top: borderMuted, bottom: borderMuted, left: borderMuted, right: borderMuted },
      },
    })),
  });
  rowHeights.push(34);

  let somaAulas = 0;

  sortedProfs.forEach((p, idx) => {
    somaAulas += p.aulas;
    const profColor = hexToSheetsColor(coresProf[p.nomeOriginal] || '#1a73e8');
    const profBg = tintSheetsColor(profColor, 0.88);
    const zebraBg = idx % 2 === 0 ? whiteColor : hexToSheetsColor('#F8FAFC');
    const email = buscarEmailProf(normalizar(p.nomeOriginal), emailMap) || '—';

    rowData.push({
      values: [
        {
          userEnteredValue: { stringValue: capitalize(p.nomeOriginal) },
          userEnteredFormat: {
            backgroundColor: profBg,
            horizontalAlignment: 'LEFT',
            verticalAlignment: 'MIDDLE',
            textFormat: { foregroundColor: profColor, fontSize: 10, bold: true },
            borders: { top: borderMuted, bottom: borderMuted, left: borderMuted, right: borderMuted },
          },
        },
        {
          userEnteredValue: { numberValue: p.aulas },
          userEnteredFormat: {
            backgroundColor: zebraBg,
            horizontalAlignment: 'CENTER',
            verticalAlignment: 'MIDDLE',
            textFormat: { foregroundColor: darkSlate, fontSize: 10, bold: true },
            borders: { top: borderMuted, bottom: borderMuted, left: borderMuted, right: borderMuted },
          },
        },
        {
          userEnteredValue: { stringValue: Array.from(p.turmas).join(', ') },
          userEnteredFormat: {
            backgroundColor: zebraBg,
            horizontalAlignment: 'CENTER',
            verticalAlignment: 'MIDDLE',
            wrapStrategy: 'WRAP',
            textFormat: { foregroundColor: mutedSlate, fontSize: 9 },
            borders: { top: borderMuted, bottom: borderMuted, left: borderMuted, right: borderMuted },
          },
        },
        {
          userEnteredValue: { stringValue: Array.from(p.dias).join(', ') },
          userEnteredFormat: {
            backgroundColor: zebraBg,
            horizontalAlignment: 'LEFT',
            verticalAlignment: 'MIDDLE',
            wrapStrategy: 'WRAP',
            textFormat: { foregroundColor: mutedSlate, fontSize: 9 },
            borders: { top: borderMuted, bottom: borderMuted, left: borderMuted, right: borderMuted },
          },
        },
        {
          userEnteredValue: { stringValue: email },
          userEnteredFormat: {
            backgroundColor: zebraBg,
            horizontalAlignment: 'LEFT',
            verticalAlignment: 'MIDDLE',
            textFormat: { foregroundColor: mutedSlate, fontSize: 9 },
            borders: { top: borderMuted, bottom: borderMuted, left: borderMuted, right: borderMuted },
          },
        },
      ],
    });
    rowHeights.push(28);
  });

  rowData.push({
    values: [
      {
        userEnteredValue: { stringValue: `Total (${sortedProfs.length} professores regulares)` },
        userEnteredFormat: {
          backgroundColor: totalBg,
          horizontalAlignment: 'LEFT',
          verticalAlignment: 'MIDDLE',
          textFormat: { foregroundColor: darkSlate, fontSize: 10, bold: true },
          borders: { top: borderMuted, bottom: borderMuted, left: borderMuted, right: borderMuted },
        },
      },
      {
        userEnteredValue: { numberValue: somaAulas },
        userEnteredFormat: {
          backgroundColor: totalBg,
          horizontalAlignment: 'CENTER',
          verticalAlignment: 'MIDDLE',
          textFormat: { foregroundColor: darkSlate, fontSize: 10, bold: true },
          borders: { top: borderMuted, bottom: borderMuted, left: borderMuted, right: borderMuted },
        },
      },
      ...['', '', ''].map(() => ({
        userEnteredValue: { stringValue: '' },
        userEnteredFormat: {
          backgroundColor: totalBg,
          borders: { top: borderMuted, bottom: borderMuted, left: borderMuted, right: borderMuted },
        },
      })),
    ],
  });
  rowHeights.push(30);

  return {
    title: sheetTitle,
    rowCount: rowData.length,
    columnCount: headers.length,
    frozenRowCount: 1,
    frozenColumnCount: 1,
    rowData,
    merges: [],
    rowHeights,
    colWidths: [220, 130, 175, 230, 260],
  };
}

function specToSpreadsheetSheet(spec: SheetBuildSpec, sheetId: number) {
  return {
    properties: {
      sheetId,
      title: spec.title,
      gridProperties: {
        rowCount: spec.rowCount,
        columnCount: spec.columnCount,
        frozenRowCount: spec.frozenRowCount,
        frozenColumnCount: spec.frozenColumnCount,
      },
    },
    data: [
      {
        startRow: 0,
        startColumn: 0,
        rowData: spec.rowData,
        rowMetadata: spec.rowHeights.map((px) => ({ pixelSize: px })),
        columnMetadata: spec.colWidths.map((px) => ({ pixelSize: px })),
      },
    ],
    merges: spec.merges.map((m) => ({ sheetId, ...m })),
  };
}

function buildUpdateRequestsForSpec(spec: SheetBuildSpec, sheetId: number, existsAlready: boolean) {
  const requests: Record<string, unknown>[] = [];

  if (!existsAlready) {
    requests.push({
      addSheet: {
        properties: {
          sheetId,
          title: spec.title,
          gridProperties: {
            rowCount: spec.rowCount,
            columnCount: spec.columnCount,
            frozenRowCount: spec.frozenRowCount,
            frozenColumnCount: spec.frozenColumnCount,
          },
        },
      },
    });
  } else {
    requests.push({
      unmergeCells: {
        range: {
          sheetId,
          startRowIndex: 0,
          startColumnIndex: 0,
        },
      },
    });
    requests.push({
      updateSheetProperties: {
        properties: {
          sheetId,
          gridProperties: {
            rowCount: spec.rowCount,
            columnCount: spec.columnCount,
            frozenRowCount: spec.frozenRowCount,
            frozenColumnCount: spec.frozenColumnCount,
          },
        },
        fields:
          'gridProperties.rowCount,gridProperties.columnCount,gridProperties.frozenRowCount,gridProperties.frozenColumnCount',
      },
    });
  }

  requests.push({
    updateCells: {
      start: { sheetId, rowIndex: 0, columnIndex: 0 },
      rows: spec.rowData,
      fields: 'userEnteredValue,userEnteredFormat,textFormatRuns',
    },
  });

  spec.merges.forEach((m) => {
    requests.push({
      mergeCells: {
        range: { sheetId, ...m },
        mergeType: 'MERGE_ALL',
      },
    });
  });

  spec.colWidths.forEach((px, idx) => {
    requests.push({
      updateDimensionProperties: {
        range: {
          sheetId,
          dimension: 'COLUMNS',
          startIndex: idx,
          endIndex: idx + 1,
        },
        properties: { pixelSize: px },
        fields: 'pixelSize',
      },
    });
  });

  spec.rowHeights.forEach((px, idx) => {
    requests.push({
      updateDimensionProperties: {
        range: {
          sheetId,
          dimension: 'ROWS',
          startIndex: idx,
          endIndex: idx + 1,
        },
        properties: { pixelSize: px },
        fields: 'pixelSize',
      },
    });
  });

  return requests;
}

export interface ExportScheduleSheetsParams {
  accessToken: string;
  mode: 'new' | 'existing';
  spreadsheetTitle?: string;
  spreadsheetIdOrUrl?: string;
  targetSheetTitle?: string;
  registros: RegistroAula[];
  coresProf: Record<string, string>;
  emailEntries: EmailEntry[];
  includeEspeciais: boolean;
  includeResumoSheet: boolean;
}

export interface ExportScheduleSheetsResult {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  sheetTitle: string;
  totalAulas: number;
}

function handleSheetsApiError(status: number, errBody: { error?: { message?: string; status?: string } }): never {
  const msg = errBody?.error?.message || '';
  if (
    status === 403 &&
    (msg.toLowerCase().includes('insufficient') ||
      msg.toLowerCase().includes('permission') ||
      errBody?.error?.status === 'PERMISSION_DENIED')
  ) {
    throw new Error(
      'Permissão insuficiente para gravar no Google Sheets. Clique em "Sair" e reconecte sua conta Google acima para autorizar a edição de planilhas.'
    );
  }
  throw new Error(msg || `Erro na API do Google Sheets (HTTP ${status})`);
}

export async function exportScheduleToGoogleSheets(
  params: ExportScheduleSheetsParams
): Promise<ExportScheduleSheetsResult> {
  const {
    accessToken,
    mode,
    spreadsheetTitle = 'Horário Escolar — EMPMC 2026',
    spreadsheetIdOrUrl = '',
    targetSheetTitle = 'Grade Horária',
    registros,
    coresProf,
    emailEntries,
    includeEspeciais,
    includeResumoSheet,
  } = params;

  const mainTitle = targetSheetTitle.trim() || 'Grade Horária';
  const resumoTitle = 'Professores & Carga';

  const { spec: gradeSpec, totalAulas } = buildGradeSheetSpec(
    mainTitle,
    registros,
    coresProf,
    includeEspeciais
  );

  const resumoSpec = includeResumoSheet
    ? buildResumoSheetSpec(resumoTitle, registros, coresProf, emailEntries)
    : null;

  if (mode === 'new') {
    const sheetsPayload = [specToSpreadsheetSheet(gradeSpec, 0)];
    if (resumoSpec && resumoTitle !== mainTitle) {
      sheetsPayload.push(specToSpreadsheetSheet(resumoSpec, 1));
    }

    const res = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        properties: {
          title: spreadsheetTitle.trim() || 'Horário Escolar — EMPMC 2026',
          locale: 'pt_BR',
        },
        sheets: sheetsPayload,
      }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      handleSheetsApiError(res.status, err);
    }

    const data = await res.json();
    const createdId = String(data.spreadsheetId || '');
    const createdUrl =
      String(data.spreadsheetUrl || '') ||
      `https://docs.google.com/spreadsheets/d/${createdId}/edit`;

    return {
      spreadsheetId: createdId,
      spreadsheetUrl: createdUrl,
      title: data?.properties?.title || spreadsheetTitle,
      sheetTitle: mainTitle,
      totalAulas,
    };
  }

  const spreadsheetId = extractSpreadsheetId(spreadsheetIdOrUrl);
  if (!spreadsheetId) {
    throw new Error('Informe a URL ou o ID da planilha existente para exportar.');
  }

  const meta = await fetchSpreadsheetMetadata(spreadsheetId, accessToken);
  const usedIds = new Set(meta.sheetInfos.map((s) => s.sheetId));
  const nextUniqueId = (seed: number) => {
    let id = seed;
    while (usedIds.has(id)) id++;
    usedIds.add(id);
    return id;
  };

  const existingMain = meta.sheetInfos.find(
    (s) => normalizar(s.title) === normalizar(mainTitle)
  );
  const mainSheetId = existingMain ? existingMain.sheetId : nextUniqueId(1001);

  const requests: Record<string, unknown>[] = [
    ...buildUpdateRequestsForSpec(gradeSpec, mainSheetId, Boolean(existingMain)),
  ];

  if (resumoSpec && normalizar(resumoTitle) !== normalizar(mainTitle)) {
    const existingResumo = meta.sheetInfos.find(
      (s) => normalizar(s.title) === normalizar(resumoTitle)
    );
    const resumoSheetId = existingResumo ? existingResumo.sheetId : nextUniqueId(1002);
    requests.push(
      ...buildUpdateRequestsForSpec(resumoSpec, resumoSheetId, Boolean(existingResumo))
    );
  }

  const batchRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requests }),
    }
  );

  if (!batchRes.ok) {
    const err = await batchRes.json().catch(() => ({}));
    handleSheetsApiError(batchRes.status, err);
  }

  return {
    spreadsheetId,
    spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit#gid=${mainSheetId}`,
    title: meta.title,
    sheetTitle: existingMain ? existingMain.title : mainTitle,
    totalAulas,
  };
}

