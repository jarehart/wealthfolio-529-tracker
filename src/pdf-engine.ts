// The Wealthfolio iframe loads packaged modules but restricts dedicated workers.
// PDF.js installs its local message handler when this module is evaluated.
import 'pdfjs-dist/legacy/build/pdf.worker.mjs';
export { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
