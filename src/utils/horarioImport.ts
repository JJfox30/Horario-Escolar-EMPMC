import { PositionedText } from './horarioImportParser';
// Assets locais (sem CDN): o arquivo do usuário nunca sai do navegador.
// Estes imports só entram no chunk preguiçoso de importação.
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import tesseractWorkerUrl from 'tesseract.js/dist/worker.min.js?url';
import tesseractCoreUrl from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url';
import porLangUrl from '@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz?url';

export type ImportProgress = (message: string) => void;

function absoluteUrl(url: string): string {
  return new URL(url, window.location.href).href;
}

export async function extractPdfText(
  file: File,
  onProgress?: ImportProgress
): Promise<PositionedText[]> {
  onProgress?.('Lendo o PDF no seu navegador…');
  const pdfjs = await import(/* viteChunkName: "pdf-import" */ 'pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = absoluteUrl(pdfWorkerUrl);
  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data });
  const doc = await loadingTask.promise;
  const items: PositionedText[] = [];
  try {
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
      onProgress?.(`Lendo página ${pageNumber} de ${doc.numPages} do PDF…`);
      const page = await doc.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      content.items.forEach((item) => {
        if (!('str' in item) || !item.str.trim()) return;
        const [, , , , x, y] = item.transform;
        items.push({
          text: item.str,
          x,
          // PDF mede de baixo para cima; a prévia usa topo como origem.
          y: viewport.height - y - item.height,
          width: item.width,
          height: item.height || 10,
          page: pageNumber - 1,
        });
      });
    }
  } finally {
    await loadingTask.destroy();
  }
  if (!items.length) {
    throw new Error(
      'Este PDF não tem camada de texto (parece ser imagem escaneada). Tire uma foto ou envie como imagem para usar a leitura por OCR.'
    );
  }
  return items;
}

export async function extractImageText(
  file: File,
  onProgress?: ImportProgress
): Promise<PositionedText[]> {
  onProgress?.('Preparando a leitura da imagem (OCR em português)…');
  const Tesseract = (await import(/* viteChunkName: "ocr-tesseract" */ 'tesseract.js')).default;
  const langResponse = await fetch(absoluteUrl(porLangUrl));
  if (!langResponse.ok) {
    throw new Error('Não foi possível carregar o idioma português do OCR.');
  }
  const langData = new Uint8Array(await langResponse.arrayBuffer());
  const worker = await Tesseract.createWorker(
    [{ code: 'por', data: langData }],
    Tesseract.OEM.LSTM_ONLY,
    {
      workerPath: absoluteUrl(tesseractWorkerUrl),
      corePath: absoluteUrl(tesseractCoreUrl),
      cacheMethod: 'none',
      gzip: true,
      logger: (message) => {
        if (message.status === 'recognizing text') {
          onProgress?.(
            `Lendo a imagem… ${Math.round(message.progress * 100)}%`
          );
        }
      },
    }
  );
  try {
    await worker.setParameters({
      tessedit_pageseg_mode: Tesseract.PSM.AUTO,
      preserve_interword_spaces: '1',
    });
    const result = await worker.recognize(file, {}, { blocks: true, text: true });
    const items: PositionedText[] = [];
    result.data.blocks?.forEach((block) => {
      block.paragraphs.forEach((paragraph) => {
        paragraph.lines.forEach((line) => {
          line.words.forEach((word) => {
            if (!word.text.trim()) return;
            items.push({
              text: word.text,
              x: word.bbox.x0,
              y: word.bbox.y0,
              width: Math.max(1, word.bbox.x1 - word.bbox.x0),
              height: Math.max(1, word.bbox.y1 - word.bbox.y0),
              page: 0,
              confidence: word.confidence,
            });
          });
        });
      });
    });
    if (!items.length) {
      throw new Error(
        'Não consegui ler texto nesta imagem. Tente uma foto reta, bem iluminada, sem sombra e com a tabela inteira no enquadramento.'
      );
    }
    return items;
  } finally {
    await worker.terminate();
  }
}

export async function extractScheduleText(
  file: File,
  onProgress?: ImportProgress
): Promise<PositionedText[]> {
  const isPdf =
    file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  return isPdf
    ? extractPdfText(file, onProgress)
    : extractImageText(file, onProgress);
}
