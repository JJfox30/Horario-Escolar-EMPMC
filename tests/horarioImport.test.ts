import { describe, expect, test } from 'bun:test';
import { getDefaultRegistros } from '../src/data/defaultSchedule';
import {
  DEFAULT_ESCOLA_CONFIG,
  setActiveEscolaConfig,
} from '../src/utils/escolaConfig';
import { buildSchedulePDF } from '../src/utils/pdfExporter';
import {
  parsePositionedSchedule,
  previewCellsToRegistros,
  PositionedText,
} from '../src/utils/horarioImportParser';

describe('importação de horário pronto', () => {
  test('PDF exportado pelo sistema volta pela importação com 315 aulas', async () => {
    setActiveEscolaConfig(DEFAULT_ESCOLA_CONFIG);
    const doc = buildSchedulePDF({
      registros: getDefaultRegistros(),
      turmasVisiveis: DEFAULT_ESCOLA_CONFIG.turmas.map((t) => t.nome),
      diasUsados: DEFAULT_ESCOLA_CONFIG.dias.map((d) => d.nome),
      horariosUsados: DEFAULT_ESCOLA_CONFIG.horarios.map((h) => h.rotulo),
      coresProf: {},
      activeFilterSummary: [],
    });
    const data = new Uint8Array(doc.output('arraybuffer'));
    // pdf.js no ambiente de teste (Node/Bun), mesma extração posicionada
    // que o navegador faz com a versão preguiçosa.
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const loadingTask = pdfjs.getDocument({ data });
    const pdf = await loadingTask.promise;
    const items: PositionedText[] = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      content.items.forEach((item: any) => {
        if (!item.str?.trim()) return;
        const [, , , , x, y] = item.transform;
        items.push({
          text: item.str,
          x,
          y: viewport.height - y - item.height,
          width: item.width,
          height: item.height || 10,
          page: pageNumber - 1,
        });
      });
    }
    await loadingTask.destroy();

    const preview = parsePositionedSchedule(items, DEFAULT_ESCOLA_CONFIG);
    expect(preview.total).toBe(315);
    expect(preview.reconhecidas).toBe(315);
    expect(preview.vazias).toBe(0);
    const registros = previewCellsToRegistros(preview.cells);
    expect(registros).toHaveLength(315);
    expect(registros.some((r) => r.professor.includes('KÊNIA'))).toBe(true);
    expect(registros.some((r) => r.professor.includes('KÊNCIA'))).toBe(false);
  });

  test('prévia marca célula duvidosa e vazia, sem aplicar nada', () => {
    const config = {
      ...DEFAULT_ESCOLA_CONFIG,
      turmas: DEFAULT_ESCOLA_CONFIG.turmas.slice(0, 2),
      dias: DEFAULT_ESCOLA_CONFIG.dias.slice(0, 1),
      horarios: DEFAULT_ESCOLA_CONFIG.horarios.slice(0, 1),
    };
    const items: PositionedText[] = [
      { text: '6A', x: 300, y: 10, width: 30, height: 12, page: 0, confidence: 95 },
      { text: '7B', x: 560, y: 10, width: 30, height: 12, page: 0, confidence: 95 },
      { text: 'Segunda', x: 20, y: 80, width: 80, height: 14, page: 0, confidence: 96 },
      { text: '1°', x: 150, y: 80, width: 20, height: 12, page: 0, confidence: 90 },
      { text: 'MAT', x: 280, y: 80, width: 50, height: 12, page: 0, confidence: 45 },
      { text: 'JORDAN', x: 340, y: 80, width: 70, height: 12, page: 0, confidence: 50 },
    ];
    const preview = parsePositionedSchedule(items, config);
    expect(preview.cells).toHaveLength(2);
    expect(preview.cells[0].texto).toContain('MAT');
    expect(preview.cells[0].confianca).toBe('baixa');
    expect(preview.cells[1].confianca).toBe('vazia');
    expect(previewCellsToRegistros(preview.cells)).toHaveLength(1);
  });
});
