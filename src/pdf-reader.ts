import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { StatementTextRow } from './statement-text.ts';

export const maxPdfBytes = 12 * 1024 * 1024;
const maxPages = 25;
const maxTextLength = 180_000;

type PositionedText = { x: number; y: number; text: string };

function pageRows(items: PositionedText[], page: number): StatementTextRow[] {
  const rows: { y: number; items: PositionedText[] }[] = [];
  for (const item of items.sort((left, right) => left.y - right.y || left.x - right.x)) {
    const current = rows.at(-1);
    if (current && Math.abs(item.y - current.y) <= 2) current.items.push(item);
    else rows.push({ y: item.y, items: [item] });
  }
  return rows.map(({ y, items }) => ({
    page,
    top: y,
    text: items.sort((left, right) => left.x - right.x).map(({ text }) => text).join(' '),
  }));
}

async function extractRows(document: PDFDocumentProxy): Promise<StatementTextRow[]> {
  if (document.numPages > maxPages) throw new Error(`Choose a statement with at most ${maxPages} pages.`);
  const rows: StatementTextRow[] = [];
  let textLength = 0;
  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
    const page = await document.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1 });
    const { items } = await page.getTextContent();
    const positioned = items.flatMap((item) => {
      if (!('str' in item) || !item.str.trim()) return [];
      const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
      return [{ x, y, text: item.str.trim() }];
    });
    const lines = pageRows(positioned, pageNumber);
    textLength += lines.reduce((count, { text }) => count + text.length, 0);
    if (textLength > maxTextLength) throw new Error('This PDF has too much text. Try the statement summary pages.');
    for (const line of lines) rows.push(line);
  }
  if (!rows.length) throw new Error('This PDF has no readable text. Enter the statement figures manually.');
  return rows;
}

export async function readStatementPdf(file: File): Promise<StatementTextRow[]> {
  if (file.size > maxPdfBytes) throw new Error('Choose a PDF no larger than 12 MiB.');
  const data = new Uint8Array(await file.arrayBuffer());
  if (!new TextDecoder().decode(data.subarray(0, 1024)).includes('%PDF-')) throw new Error('Choose a valid PDF statement.');
  let task: PDFDocumentLoadingTask | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let extracted = false;

  try {
    const { getDocument } = await import('./pdf-engine.ts');
    task = getDocument({ data, useWorkerFetch: false, useWasm: false, stopAtErrors: true, disableFontFace: true, verbosity: 0 });
    const rows = await Promise.race([
      task.promise.then(extractRows),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('This PDF took too long to read. Try the summary pages or paste the statement rows.')), 20_000);
      }),
    ]);
    extracted = true;
    return rows;
  } catch (failure) {
    if (failure instanceof Error && failure.name === 'PasswordException') {
      throw new Error('This PDF requires a password. Enter the statement figures manually or choose a readable copy.');
    }
    throw failure;
  } finally {
    clearTimeout(timer);
    const shutdown = task?.destroy().catch(() => {});
    if (extracted) await shutdown;
  }
}
