import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { EscolaConfig, RegistroAula } from '../types/schedule';
import {
  EntradaPdfGrade,
  PaginaPdfGrade,
  montarPaginasPdfGrade,
  nomeArquivoPdfGrade,
} from './pdfGrade';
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

/*
 * PDF da grade por turma/professor (item 7/10).
 *
 * jsPDF + jspdf-autotable já estavam no projeto (exportação filtrada
 * acima): reaproveitar é o menor peso — nenhuma biblioteca nova, sem
 * backend e sem depender da impressão do navegador. A4 paisagem,
 * sempre claro (impressão), uma página por turma/professor com quebra
 * explícita; larguras de coluna calculadas para caber na área útil,
 * então nenhuma coluna é cortada.
 */

export interface BuildGradePDFParams {
  paginas: PaginaPdfGrade[];
  config: EscolaConfig;
  /** Cores por rótulo de professor (dados.cores), para o fundo suave. */
  coresProf?: Record<string, string>;
  /** Data de geração (testes/relatório); padrão: agora. */
  geradoEm?: Date;
}

const MARGEM_MM = 10;
const CABECALHO_MM = 22;

function corFundoCelula(
  pagina: PaginaPdfGrade,
  linhaIdx: number,
  colunaIdx: number,
  coresProf: Record<string, string>
): [number, number, number] | null {
  const celula = pagina.linhas[linhaIdx]?.celulas[colunaIdx];
  if (!celula || celula.vazia) {
    return celula?.tipo === 'janela' ? [254, 249, 195] : null;
  }
  if (celula.tipo === 'especial') return [254, 243, 199];
  if (celula.tipo === 'acepate') return [252, 231, 243];
  if (celula.tipo === 'substituicao') return [254, 226, 226];
  if (celula.corChave && coresProf[celula.corChave]) {
    return tintRgb(hexToRgb(coresProf[celula.corChave]), 0.9);
  }
  return null;
}

function desenharCabecalhoPagina(
  doc: jsPDF,
  pagina: PaginaPdfGrade,
  config: EscolaConfig,
  geradoEm: Date
): void {
  const largura = doc.internal.pageSize.getWidth();
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, largura, CABECALHO_MM, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(pagina.titulo, 12, 9.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Horário Escolar — ${config.nomeEscola.trim() || 'Escola'} · Ano letivo ${config.anoLetivo}`,
    12,
    16
  );
  doc.text(pagina.subtitulo, 12, 20.2);

  doc.setFontSize(8.5);
  doc.text(
    `Gerado em ${geradoEm.toLocaleDateString('pt-BR')}`,
    largura - 12,
    9.5,
    { align: 'right' }
  );
  doc.text(
    pagina.modo === 'turma' ? 'Grade por turma' : 'Grade por professor',
    largura - 12,
    16,
    { align: 'right' }
  );
}

export function buildGradePDF({
  paginas,
  config,
  coresProf = {},
  geradoEm = new Date(),
}: BuildGradePDFParams): jsPDF {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });
  const larguraPagina = doc.internal.pageSize.getWidth();
  const areaUtil = larguraPagina - MARGEM_MM * 2;

  if (!paginas.length) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(30, 41, 59);
    doc.text('Nenhuma grade para exportar', MARGEM_MM, 20);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Horário Escolar — ${config.nomeEscola.trim() || 'Escola'} · Ano letivo ${config.anoLetivo} · Gerado em ${geradoEm.toLocaleDateString('pt-BR')}`,
      MARGEM_MM,
      28
    );
    return doc;
  }

  // Rodapé por página física (uma turma/professor pode transbordar
  // para uma segunda folha se houver muitos horários; o cabeçalho da
  // tabela repete e o rodapé identifica de quem é a continuação).
  const rodapePorPagina: string[] = [];

  paginas.forEach((pagina, paginaIdx) => {
    if (paginaIdx > 0) doc.addPage('a4', 'landscape');
    const primeiraPaginaFisica = doc.getNumberOfPages();
    desenharCabecalhoPagina(doc, pagina, config, geradoEm);

    const qtdDias = Math.max(pagina.dias.length, 1);
    const larguraAula = 24;
    const larguraDia = (areaUtil - larguraAula) / qtdDias;
    const fonte = qtdDias <= 5 ? 9 : qtdDias === 6 ? 8.2 : 7.2;
    // Linhas esticadas para preencher a folha A4 (leitura impressa),
    // sem passar da área útil: se houver horários demais, a tabela
    // continua na folha seguinte com o cabeçalho repetido.
    const alturaDisponivel =
      doc.internal.pageSize.getHeight() - (CABECALHO_MM + 3) - 12 - 10;
    const alturaMinimaLinha = Math.min(
      22,
      Math.max(0, alturaDisponivel / Math.max(pagina.linhas.length, 1))
    );

    const columnStyles: Record<number, { cellWidth: number }> = {
      0: { cellWidth: larguraAula },
    };
    pagina.dias.forEach((_, i) => {
      columnStyles[i + 1] = { cellWidth: larguraDia };
    });

    autoTable(doc, {
      head: [['Aula', ...pagina.dias]],
      body: pagina.linhas.map((linha) => [
        linha.faixa ? `${linha.horario}\n${linha.faixa}` : linha.horario,
        ...linha.celulas.map((celula) => celula.texto),
      ]),
      startY: CABECALHO_MM + 3,
      margin: { left: MARGEM_MM, right: MARGEM_MM, bottom: 12 },
      theme: 'grid',
      tableWidth: areaUtil,
      rowPageBreak: 'avoid',
      showHead: 'everyPage',
      styles: {
        font: 'helvetica',
        fontSize: fonte,
        cellPadding: 1.6,
        halign: 'center',
        valign: 'middle',
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
        textColor: [30, 41, 59],
        overflow: 'linebreak',
        minCellHeight: alturaMinimaLinha,
      },
      headStyles: {
        fillColor: [30, 41, 59],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: fonte + 0.6,
        cellPadding: 2,
        minCellHeight: 9,
      },
      columnStyles,
      didParseCell: (data) => {
        if (data.section !== 'body') return;
        if (data.column.index === 0) {
          data.cell.styles.fillColor = [240, 253, 244];
          data.cell.styles.textColor = [21, 101, 52];
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.fontSize = fonte;
          return;
        }
        const celula =
          pagina.linhas[data.row.index]?.celulas[data.column.index - 1];
        if (!celula) return;
        const fundo = corFundoCelula(
          pagina,
          data.row.index,
          data.column.index - 1,
          coresProf
        );
        if (fundo) data.cell.styles.fillColor = fundo;
        if (celula.vazia) {
          data.cell.styles.textColor =
            celula.tipo === 'janela' ? [133, 77, 14] : [148, 163, 184];
          if (celula.tipo === 'janela') {
            data.cell.styles.fontStyle = 'italic';
          }
        } else {
          data.cell.styles.fontStyle = 'bold';
        }
      },
    });

    const ultimaPaginaFisica = doc.getNumberOfPages();
    for (let p = primeiraPaginaFisica; p <= ultimaPaginaFisica; p += 1) {
      rodapePorPagina[p - 1] =
        `${config.nomeEscola.trim() || 'Escola'} ${config.anoLetivo} — ${pagina.titulo}`;
    }
  });

  const totalPaginas = doc.getNumberOfPages();
  for (let p = 1; p <= totalPaginas; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${rodapePorPagina[p - 1] || ''} · Página ${p} de ${totalPaginas}`,
      larguraPagina - MARGEM_MM,
      doc.internal.pageSize.getHeight() - 5,
      { align: 'right' }
    );
  }

  return doc;
}

export interface ExportGradePDFParams extends EntradaPdfGrade {
  coresProf?: Record<string, string>;
  geradoEm?: Date;
}

/** Monta as páginas, gera o PDF e baixa com nome descritivo. */
export function exportGradeToPDF(params: ExportGradePDFParams): PaginaPdfGrade[] {
  const paginas = montarPaginasPdfGrade(params);
  const doc = buildGradePDF({
    paginas,
    config: params.config,
    coresProf: params.coresProf,
    geradoEm: params.geradoEm,
  });
  doc.save(nomeArquivoPdfGrade(params.config, params.modo, params.selecao));
  return paginas;
}
