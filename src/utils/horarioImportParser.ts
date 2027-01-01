import { EscolaConfig, RegistroAula } from '../types/schedule';
import { normalizar, parseCellToRegistro } from './scheduleParser';

export interface PositionedText {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  page: number;
  confidence?: number; // 0–100, quando vem de OCR
}

export type ImportConfidence = 'alta' | 'media' | 'baixa' | 'vazia';

export interface ImportPreviewCell {
  dia: string;
  horario: string;
  turma: string;
  texto: string;
  confianca: ImportConfidence;
}

export interface ImportPreview {
  cells: ImportPreviewCell[];
  reconhecidas: number;
  total: number;
  duvidosas: number;
  vazias: number;
  avisos: string[];
}

interface Anchor {
  key: string;
  x: number;
  y: number;
  page: number;
}

const DIA_ALIASES: Record<string, string[]> = {
  'SEGUNDA-FEIRA': ['SEGUNDA', 'SEG'],
  'TERCA-FEIRA': ['TERCA', 'TER'],
  'QUARTA-FEIRA': ['QUARTA', 'QUA'],
  'QUINTA-FEIRA': ['QUINTA', 'QUI'],
  'SEXTA-FEIRA': ['SEXTA', 'SEX'],
  SABADO: ['SABADO', 'SAB'],
  DOMINGO: ['DOMINGO', 'DOM'],
};

function centerX(item: PositionedText): number {
  return item.x + item.width / 2;
}

function centerY(item: PositionedText): number {
  return item.y + item.height / 2;
}

function cleanToken(text: string): string {
  return normalizar(text)
    .replace(/[º°]/g, '')
    .replace(/[^A-Z0-9]/g, '');
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/** Agrupa âncoras repetidas (mesma chave) mantendo a posição mediana. */
function dedupeAnchors(anchors: Anchor[]): Anchor[] {
  const byKey = new Map<string, Anchor[]>();
  anchors.forEach((a) => {
    const list = byKey.get(a.key) || [];
    list.push(a);
    byKey.set(a.key, list);
  });
  return [...byKey.entries()].map(([key, list]) => ({
    key,
    x: median(list.map((a) => a.x)),
    y: median(list.map((a) => a.y)),
    page: list[0].page,
  }));
}

function findTurmaAnchors(
  items: PositionedText[],
  config: EscolaConfig,
  pageWidth: number
): Anchor[] {
  const turmas = config.turmas.map((t) => ({
    nome: t.nome,
    clean: cleanToken(t.nome),
  }));
  const anchors: Anchor[] = [];
  items.forEach((item) => {
    const clean = cleanToken(item.text);
    const turma = turmas.find((t) => t.clean && t.clean === clean);
    if (turma) {
      anchors.push({
        key: turma.nome,
        x: centerX(item),
        y: centerY(item),
        page: item.page,
      });
    }
  });
  if (!anchors.length) return [];

  // Foto/OCR costuma perder o cabeçalho branco sobre fundo escuro, mas cada
  // célula cita a turma ("6A · MAT ..."). Agrupamentos repetidos da mesma
  // turma revelam as colunas mesmo sem cabeçalho.
  const tolerance = Math.max(24, pageWidth * 0.04);
  const repeated: Anchor[] = [];
  config.turmas.forEach((turma) => {
    const own = anchors
      .filter((a) => a.key === turma.nome)
      .sort((a, b) => a.x - b.x);
    const clusters: Anchor[][] = [];
    own.forEach((anchor) => {
      const cluster = clusters.find(
        (c) => Math.abs(median(c.map((x) => x.x)) - anchor.x) <= tolerance
      );
      if (cluster) cluster.push(anchor);
      else clusters.push([anchor]);
    });
    const bestCluster = clusters.sort((a, b) => b.length - a.length)[0];
    if (bestCluster && bestCluster.length >= 3) {
      repeated.push({
        key: turma.nome,
        x: median(bestCluster.map((a) => a.x)),
        y: Math.min(...bestCluster.map((a) => a.y)) - 28,
        page: bestCluster[0].page,
      });
    }
  });
  if (repeated.length >= Math.max(2, Math.ceil(config.turmas.length / 2))) {
    const sorted = repeated.sort((a, b) => a.x - b.x);
    const spacings: number[] = [];
    for (let i = 1; i < sorted.length; i++) {
      spacings.push(sorted[i].x - sorted[i - 1].x);
    }
    const spacing = median(spacings) || pageWidth / config.turmas.length;
    // O prefixo fica perto da borda esquerda da célula; o centro da coluna
    // fica um pouco à direita dele.
    return sorted.map((a) => ({ ...a, x: a.x + spacing * 0.32 }));
  }

  // Sem repetição, o cabeçalho é a faixa horizontal com mais turmas distintas.
  const byBand = new Map<string, Anchor[]>();
  anchors.forEach((a) => {
    const band = `${a.page}:${Math.round(a.y / 24)}`;
    const list = byBand.get(band) || [];
    list.push(a);
    byBand.set(band, list);
  });
  const best = [...byBand.values()].sort((a, b) => {
    const distinct =
      new Set(b.map((x) => x.key)).size - new Set(a.map((x) => x.key)).size;
    if (distinct) return distinct;
    // Empate entre a linha "Turmas: 6A · 7B..." do título e o cabeçalho da
    // tabela: o cabeçalho é o de baixo.
    return median(b.map((x) => x.y)) - median(a.map((x) => x.y));
  })[0];
  return dedupeAnchors(best).sort((a, b) => a.x - b.x);
}

function findDiaAnchors(
  items: PositionedText[],
  config: EscolaConfig
): Anchor[] {
  const anchors: Anchor[] = [];
  items.forEach((item) => {
    const clean = cleanToken(item.text);
    const dia = config.dias.find((d) => {
      const nome = cleanToken(d.nome);
      const label = cleanToken(d.label);
      const aliases = DIA_ALIASES[nome] || [];
      return clean === nome || clean === label || aliases.includes(clean);
    });
    if (dia) {
      anchors.push({
        key: dia.nome,
        x: centerX(item),
        y: centerY(item),
        page: item.page,
      });
    }
  });
  return dedupeAnchors(anchors);
}

function findHorarioAnchors(
  items: PositionedText[],
  config: EscolaConfig,
  maxX: number
): Anchor[] {
  const anchors: Anchor[] = [];
  items.forEach((item) => {
    // Rótulos e faixas de hora ficam na coluna da esquerda; números soltos
    // dentro das células ("TURMA 1") não são âncoras de horário.
    if (centerX(item) > maxX) return;
    const text = item.text.trim();
    const clean = cleanToken(text);
    const horario = config.horarios.find((h, index) => {
      const rotulo = cleanToken(h.rotulo);
      const numero = rotulo.replace(/[^0-9]/g, '');
      return (
        clean === rotulo ||
        // OCR costuma ler "1°" como "1P", "1º" ou só "1".
        (numero && clean === numero) ||
        (numero && clean === `${numero}P`) ||
        text === h.inicio ||
        text.includes(`${h.inicio}–${h.fim}`) ||
        text.includes(`${h.inicio}-${h.fim}`) ||
        text.startsWith(`${h.inicio}–`) ||
        text.startsWith(`${h.inicio}-`) ||
        // Faixa lida sem os dois-pontos, ex.: "0750-0840".
        clean ===
          `${h.inicio.replace(':', '')}${h.fim.replace(':', '')}` ||
        (index === 0 && clean === 'TP')
      );
    });
    if (horario) {
      anchors.push({
        key: horario.rotulo,
        x: centerX(item),
        y: centerY(item),
        page: item.page,
      });
    }
  });
  return anchors;
}

function boundaries(centers: number[]): number[] {
  const result: number[] = [-Infinity];
  for (let i = 1; i < centers.length; i++) {
    result.push((centers[i - 1] + centers[i]) / 2);
  }
  result.push(Infinity);
  return result;
}

function bandIndex(value: number, bounds: number[]): number {
  for (let i = 0; i < bounds.length - 1; i++) {
    if (value >= bounds[i] && value < bounds[i + 1]) return i;
  }
  return bounds.length - 2;
}

function joinCellText(items: PositionedText[]): string {
  const lines: PositionedText[][] = [];
  [...items]
    .sort((a, b) => centerY(a) - centerY(b) || a.x - b.x)
    .forEach((item) => {
      const line = lines.find(
        (l) => Math.abs(centerY(l[0]) - centerY(item)) <= Math.max(6, item.height * 0.7)
      );
      if (line) line.push(item);
      else lines.push([item]);
    });
  return lines
    .map((line) =>
      line
        .sort((a, b) => a.x - b.x)
        .map((i) => i.text.trim())
        .filter(Boolean)
        .join(' ')
    )
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanCellText(text: string, turma: string): string {
  let clean = text.trim();
  if (!clean || clean === '—' || clean === '-' || clean === '–') return '';
  // Remove o prefixo de turma do PDF exportado pelo sistema ("6A · MAT ..."),
  // inclusive quando o OCR lê o separador como "+".
  const turmaEscaped = turma.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  clean = clean
    .replace(new RegExp(`^${turmaEscaped}\\s*[·+\\-–—:]\\s*`, 'i'), '')
    .replace(new RegExp(`^TURMA\\s+${turmaEscaped}\\s*[·+\\-–—:]\\s*`, 'i'), '')
    .replace(/^[-–—+·\s]+/, '')
    .trim();
  // Sala na segunda linha vira "(SALA ...)" se ainda não estiver entre parênteses.
  const salaMatch = clean.match(/^(.*?)\s+(SALA\s+.+|QUADRA\s+.+)$/i);
  if (salaMatch && !clean.includes('(')) {
    clean = `${salaMatch[1].trim()} (${salaMatch[2].trim()})`;
  }
  return clean;
}

function cellConfidence(
  texto: string,
  items: PositionedText[]
): ImportConfidence {
  if (!texto) return 'vazia';
  const confidences = items
    .map((i) => i.confidence)
    .filter((c): c is number => typeof c === 'number');
  if (confidences.length) {
    const avg = confidences.reduce((a, b) => a + b, 0) / confidences.length;
    if (avg < 60) return 'baixa';
    if (avg < 82) return 'media';
    return 'alta';
  }
  if (texto.length < 3 || /�/.test(texto) || !/[A-Za-zÀ-ÿ]/.test(texto)) {
    return 'baixa';
  }
  return 'alta';
}

/**
 * Casa textos posicionados (PDF com camada de texto ou OCR) com a
 * configuração da escola ativa e devolve a prévia célula a célula.
 * Nada é aplicado aqui: a interface mostra a prévia editável primeiro.
 */
export function parsePositionedSchedule(
  items: PositionedText[],
  config: EscolaConfig
): ImportPreview {
  const avisos: string[] = [];
  const usable = items.filter((i) => i.text.trim());
  const pageWidthForAnchors = Math.max(...usable.map((i) => i.x + i.width), 1);
  const turmaAnchors = findTurmaAnchors(usable, config, pageWidthForAnchors);
  const diaAnchors = findDiaAnchors(usable, config);
  const horarioAnchorsRaw = findHorarioAnchors(
    usable,
    config,
    pageWidthForAnchors * 0.18
  );

  const pageWidth = Math.max(...usable.map((i) => i.x + i.width), 1);
  const pageHeight = Math.max(...usable.map((i) => i.y + i.height), 1);

  // Colunas das turmas: âncoras do cabeçalho ou divisão igual da largura.
  let colCenters: number[];
  let colTurmas: string[];
  if (turmaAnchors.length >= Math.max(2, Math.ceil(config.turmas.length / 2))) {
    colCenters = turmaAnchors.map((a) => a.x);
    colTurmas = turmaAnchors.map((a) => a.key);
    if (colTurmas.length < config.turmas.length) {
      avisos.push(
        `Só ${colTurmas.length} de ${config.turmas.length} turmas foram encontradas no cabeçalho; confira a prévia.`
      );
    }
  } else {
    avisos.push(
      'Cabeçalho de turmas não reconhecido; as colunas foram divididas igualmente e a prévia precisa de conferência cuidadosa.'
    );
    const left = pageWidth * 0.16;
    const width = (pageWidth - left) / config.turmas.length;
    colCenters = config.turmas.map((_, i) => left + width * (i + 0.5));
    colTurmas = config.turmas.map((t) => t.nome);
  }
  const colBounds = boundaries(colCenters);
  const headerY = turmaAnchors.length
    ? Math.max(...turmaAnchors.map((a) => a.y))
    : 0;

  // Linhas: âncoras de horário ordenadas; cada linha sabe seu dia pela
  // faixa do dia (âncora do dia fica no meio do bloco no PDF do sistema)
  // ou, sem âncoras de dia suficientes, pela ordem dias × horários.
  interface RowBand {
    dia: string;
    horario: string;
    y: number;
    page: number;
  }
  let rows: RowBand[] = [];
  const horarioAnchors = horarioAnchorsRaw
    .filter((a) => a.y > headerY - 4)
    .sort((a, b) => a.page - b.page || a.y - b.y);

  // Remove âncoras duplicadas muito próximas (rótulo + hora da mesma célula).
  const dedupedRows: Anchor[] = [];
  const rowClusterTolerance = Math.max(10, pageHeight * 0.03);
  horarioAnchors.forEach((a) => {
    const prev = dedupedRows[dedupedRows.length - 1];
    if (
      prev &&
      prev.page === a.page &&
      Math.abs(prev.y - a.y) <= rowClusterTolerance
    ) {
      return;
    }
    dedupedRows.push(a);
  });

  const expectedRows = config.dias.length * config.horarios.length;
  const singleDayImage =
    diaAnchors.length === 1 &&
    dedupedRows.length <= config.horarios.length + 2;
  if (
    dedupedRows.length >= Math.ceil(expectedRows / 2) ||
    (singleDayImage && dedupedRows.length >= Math.ceil(config.horarios.length / 2))
  ) {
    const diaByPage = new Map<number, Anchor[]>();
    diaAnchors.forEach((a) => {
      const list = diaByPage.get(a.page) || [];
      list.push(a);
      diaByPage.set(a.page, list);
    });
    rows = dedupedRows.map((a, index) => {
      let dia: string | undefined;
      const pageDias = (diaByPage.get(a.page) || []).sort((x, y) => x.y - y.y);
      if (pageDias.length >= 2) {
        const bounds = boundaries(pageDias.map((d) => d.y));
        dia = pageDias[bandIndex(a.y, bounds)]?.key;
      } else if (pageDias.length === 1) {
        dia = pageDias[0].key;
      }
      if (!dia) {
        const diaIndex = Math.min(
          config.dias.length - 1,
          Math.floor(index / config.horarios.length)
        );
        dia = config.dias[diaIndex].nome;
      }
      return { dia, horario: a.key, y: a.y, page: a.page };
    });
    if (rows.length < expectedRows && !singleDayImage) {
      avisos.push(
        `Foram encontradas ${rows.length} de ${expectedRows} linhas (dias × horários); linhas faltantes aparecem vazias na prévia.`
      );
    }
    if (singleDayImage) {
      avisos.push(
        'A imagem parece mostrar um dia só; os outros dias aparecem vazios na prévia para conferir ou preencher.'
      );
    }
  } else {
    avisos.push(
      'Horários não reconhecidos com segurança; a prévia foi montada pela ordem configurada e precisa de conferência cuidadosa.'
    );
    const top = headerY || pageHeight * 0.08;
    const rowHeight = (pageHeight - top) / expectedRows;
    config.dias.forEach((dia) => {
      config.horarios.forEach((horario) => {
        rows.push({
          dia: dia.nome,
          horario: horario.rotulo,
          y: top + rowHeight * (rows.length + 0.5),
          page: 0,
        });
      });
    });
  }

  const rowBoundsByPage = new Map<number, number[]>();
  const rowsByPage = new Map<number, RowBand[]>();
  rows.forEach((row) => {
    const list = rowsByPage.get(row.page) || [];
    list.push(row);
    rowsByPage.set(row.page, list);
  });
  rowsByPage.forEach((pageRows, page) => {
    rowBoundsByPage.set(page, boundaries(pageRows.map((r) => r.y)));
  });

  const cellItems = new Map<string, PositionedText[]>();
  usable.forEach((item) => {
    if (centerY(item) <= headerY + 2 && turmaAnchors.length) return;
    const pageRows = rowsByPage.get(item.page) || rowsByPage.get(0) || [];
    if (!pageRows.length) return;
    const bounds = rowBoundsByPage.get(item.page) || rowBoundsByPage.get(0)!;
    const row = pageRows[bandIndex(centerY(item), bounds)];
    if (!row) return;
    const col = bandIndex(centerX(item), colBounds);
    const turma = colTurmas[col];
    if (!turma) return;
    // Ignora textos que são só o dia, o horário ou a faixa de hora.
    const clean = cleanToken(item.text);
    if (
      config.dias.some(
        (d) =>
          clean === cleanToken(d.nome) ||
          clean === cleanToken(d.label) ||
          (DIA_ALIASES[cleanToken(d.nome)] || []).includes(clean)
      )
    ) {
      return;
    }
    if (
      config.horarios.some(
        (h) =>
          clean === cleanToken(h.rotulo) ||
          item.text.trim() === h.inicio ||
          item.text.trim() === h.fim ||
          item.text.trim().startsWith(`${h.inicio}–`) ||
          item.text.trim().startsWith(`${h.inicio}-`)
      )
    ) {
      return;
    }
    const key = `${row.dia}|${row.horario}|${turma}`;
    const list = cellItems.get(key) || [];
    list.push(item);
    cellItems.set(key, list);
  });

  const cells: ImportPreviewCell[] = [];
  config.dias.forEach((dia) => {
    config.horarios.forEach((horario) => {
      config.turmas.forEach((turma) => {
        const found = cellItems.get(`${dia.nome}|${horario.rotulo}|${turma.nome}`) || [];
        const texto = cleanCellText(joinCellText(found), turma.nome);
        cells.push({
          dia: dia.nome,
          horario: horario.rotulo,
          turma: turma.nome,
          texto,
          confianca: cellConfidence(texto, found),
        });
      });
    });
  });

  const reconhecidas = cells.filter((c) => c.texto).length;
  const duvidosas = cells.filter(
    (c) => c.confianca === 'baixa' || c.confianca === 'media'
  ).length;
  const vazias = cells.filter((c) => c.confianca === 'vazia').length;
  if (!reconhecidas) {
    avisos.push(
      'Nenhuma aula foi reconhecida. Tente um PDF com texto selecionável ou uma foto reta, bem iluminada e com a tabela inteira no enquadramento.'
    );
  }
  return { cells, reconhecidas, total: cells.length, duvidosas, vazias, avisos };
}

export function previewCellsToRegistros(
  cells: ImportPreviewCell[]
): RegistroAula[] {
  const registros: RegistroAula[] = [];
  cells.forEach((cell) => {
    const texto = cell.texto.trim();
    if (!texto || texto === '—' || texto === '-') return;
    const parsed = parseCellToRegistro(cell.dia, cell.horario, cell.turma, texto);
    if (parsed) registros.push(parsed);
  });
  return registros;
}
