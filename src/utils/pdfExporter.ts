import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { RegistroAula } from '../types/schedule';
import {
  DIA_CORES,
  getHorarioAula,
  getLabelDia,
  normalizar,
  escolaTitulo,
  horarioEscolarTitulo,
  ordemDiaIndex,
} from './scheduleParser';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.substring(0, 2), 16) || 26;
  const g = parseInt(clean.substring(2, 4), 16) || 115;
  const b = parseInt(clean.substring(4, 6), 16) || 232;
  return [r, g, b];
}

function tintRgb(rgb: [number, number, number], factor = 0.88): [number, number, number] {
  return [
    Math.round(rgb[0] + (255 - rgb[0]) * factor),
    Math.round(rgb[1] + (255 - rgb[1]) * factor),
    Math.round(rgb[2] + (255 - rgb[2]) * factor),
  ];
}

export interface ExportSchedulePDFParams {
  registros: RegistroAula[];
  turmasVisiveis: string[];
  diasUsados: string[];
  horariosUsados: string[];
  coresProf: Record<string, string>;
  activeFilterSummary: string[];
}

export function buildSchedulePDF({
  registros,
  turmasVisiveis,
  diasUsados,
  horariosUsados,
  coresProf,
  activeFilterSummary,
}: ExportSchedulePDFParams): jsPDF {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const mapa: Record<string, Record<string, Record<string, RegistroAula>>> = {};
  registros.forEach((r) => {
    const dk = r.dia.trim();
    const hk = r.horario.trim();
    const tk = r.turma.trim();
    if (!mapa[dk]) mapa[dk] = {};
    if (!mapa[dk][hk]) mapa[dk][hk] = {};
    mapa[dk][hk][tk] = r;
  });

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 20, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(horarioEscolarTitulo(), 12, 9.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  const filterText =
    activeFilterSummary.length > 0
      ? `Filtros: ${activeFilterSummary.join(' · ')}`
      : 'Grade Completa';
  const metaLine = `Turmas: ${turmasVisiveis.join(' · ')}   |   ${filterText}`;
  doc.text(metaLine, 12, 15.5);

  const nowStr = new Date().toLocaleDateString('pt-BR');
  doc.text(`Gerado em ${nowStr}`, doc.internal.pageSize.getWidth() - 12, 15.5, {
    align: 'right',
  });

  const head = [['Dia', 'Aula', ...turmasVisiveis]];

  type CellSpec =
    | string
    | {
        content: string;
        rowSpan?: number;
        styles?: Record<string, unknown>;
      };

  const body: CellSpec[][] = [];
  const cellColors: Record<
    string,
    { bg: [number, number, number]; text: [number, number, number] }
  > = {};

  const getDiaIndex = (dia: string) => {
    const idx = ordemDiaIndex(dia);
    return idx >= 0 && idx < 999 ? idx % 7 : 0;
  };

  let rowIdx = 0;
  diasUsados.forEach((dia) => {
    const label = getLabelDia(dia);
    const diaColor = DIA_CORES[getDiaIndex(dia)] || DIA_CORES[0];
    const diaRgb = hexToRgb(diaColor.bg);

    horariosUsados.forEach((hor, hIdx) => {
      const timeSlot = getHorarioAula(hor);
      const aulaText =
        timeSlot.inicio !== '--:--'
          ? `${hor}\n${timeSlot.inicio}–${timeSlot.fim}`
          : hor;

      const row: CellSpec[] = [];
      if (hIdx === 0) {
        row.push({
          content: label,
          rowSpan: horariosUsados.length,
          styles: {
            fillColor: diaRgb,
            textColor: [255, 255, 255],
            fontStyle: 'bold',
            halign: 'center',
            valign: 'middle',
            fontSize: 8,
          },
        });
      }

      row.push({
        content: aulaText,
        styles: {
          fillColor: [240, 253, 244],
          textColor: [21, 128, 61],
          fontStyle: 'bold',
          halign: 'center',
          valign: 'middle',
          fontSize: 7.2,
        },
      });

      turmasVisiveis.forEach((turma, tIdx) => {
        const entry = mapa[dia]?.[hor]?.[turma];
        const colIndex = tIdx + 2;
        if (!entry) {
          row.push('—');
          return;
        }

        const text = entry.salaRef
          ? `${turma} · ${entry.professor}\n${entry.salaRef}`
          : `${turma} · ${entry.professor}`;

        if (entry.tipo === 'regular') {
          const rgb = hexToRgb(coresProf[entry.professor] || '#1a73e8');
          cellColors[`${rowIdx}-${colIndex}`] = {
            bg: tintRgb(rgb, 0.88),
            text: rgb,
          };
        } else if (entry.tipo === 'acepate') {
          cellColors[`${rowIdx}-${colIndex}`] = {
            bg: [252, 231, 243],
            text: [157, 23, 77],
          };
        } else if (entry.tipo === 'substituicao') {
          cellColors[`${rowIdx}-${colIndex}`] = {
            bg: [254, 226, 226],
            text: [153, 27, 27],
          };
        } else {
          cellColors[`${rowIdx}-${colIndex}`] = {
            bg: [241, 245, 249],
            text: [51, 65, 85],
          };
        }

        row.push(text);
      });

      body.push(row);
      rowIdx++;
    });
  });

  autoTable(doc, {
    head,
    body,
    startY: 24,
    margin: { left: 10, right: 10, bottom: 12 },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7,
      cellPadding: 1.8,
      halign: 'center',
      valign: 'middle',
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      textColor: [100, 116, 139],
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
      cellPadding: 2.4,
    },
    columnStyles: {
      0: { cellWidth: 16 },
      1: { cellWidth: 21 },
    },
    didParseCell: (data) => {
      if (data.section === 'body') {
        const key = `${data.row.index}-${data.column.index}`;
        const custom = cellColors[key];
        if (custom) {
          data.cell.styles.fillColor = custom.bg;
          data.cell.styles.textColor = custom.text;
          data.cell.styles.fontStyle = 'bold';
        }
      }
    },
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      doc.setFontSize(7.5);
      doc.setTextColor(148, 163, 184);
      doc.text(
        `${escolaTitulo()} — Página ${data.pageNumber} de ${pageCount}`,
        doc.internal.pageSize.getWidth() - 10,
        doc.internal.pageSize.getHeight() - 5,
        { align: 'right' }
      );
    },
  });

  return doc;
}

export function exportScheduleToPDF(params: ExportSchedulePDFParams): void {
  const doc = buildSchedulePDF(params);
  doc.save(
    `horario-escolar-${escolaTitulo()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')}.pdf`
  );
}
