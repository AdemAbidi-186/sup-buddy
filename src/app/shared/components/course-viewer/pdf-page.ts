import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { matchPassage } from '../../../core/passage-match';

/* Version « legacy » de pdf.js : la version courante demande des navigateurs très récents */
const loadPdfJs = () => import('pdfjs-dist/legacy/build/pdf.mjs');

/* Copiés depuis node_modules par angular.json */
const ASSETS = '/pdfjs';
const MAX_PIXELS = 3000;

/* En pourcentage de la page */
export interface Highlight {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Drawing {
  canvas: HTMLCanvasElement;
  page: number;
  width: number;
  passage?: string;
  /* Faux dès qu'une autre page ou un autre zoom est demandé */
  isCurrent: () => boolean;
  onStart: (task: RenderTask) => void;
}

export async function openPdf(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  const pdfjs = await loadPdfJs();
  pdfjs.GlobalWorkerOptions.workerSrc = `${ASSETS}/pdf.worker.min.mjs`;
  return pdfjs.getDocument({
    data,
    cMapUrl: `${ASSETS}/cmaps/`,
    standardFontDataUrl: `${ASSETS}/standard_fonts/`,
    wasmUrl: `${ASSETS}/wasm/`,
  }).promise;
}

/* Dessine une page et renvoie les zones du passage cité ; null si le dessin n'est plus d'actualité */
export async function drawPage(pdf: PDFDocumentProxy, { canvas, page, width, passage, isCurrent, onStart }: Drawing): Promise<Highlight[] | null> {
  const pdfjs = await loadPdfJs();
  const sheet = await pdf.getPage(page);
  if (!isCurrent()) return null;

  const base = sheet.getViewport({ scale: 1 });
  const viewport = sheet.getViewport({ scale: Math.min(MAX_PIXELS, width * (globalThis.devicePixelRatio || 1)) / base.width });
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const task = sheet.render({ canvas, viewport });
  onStart(task);
  await task.promise;
  if (!passage) return isCurrent() ? [] : null;

  const { items } = await sheet.getTextContent();
  if (!isCurrent()) return null;
  const fragments = items.filter(i => 'str' in i);
  const matches = matchPassage(
    fragments.map(f => f.str),
    passage,
  );
  return fragments
    .filter((f, i) => matches[i] && f.str.trim())
    .map(f => {
      const [a, b, , , x, y] = pdfjs.Util.transform(base.transform, f.transform) as number[];
      const size = Math.hypot(a, b);
      return {
        left: (x / base.width) * 100,
        top: ((y - size) / base.height) * 100,
        width: (f.width / base.width) * 100,
        height: ((size * 1.25) / base.height) * 100,
      };
    });
}
