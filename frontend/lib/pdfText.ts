/**
 * Read a PDF's text in the browser. Used for resumes too big to upload:
 * Vercel caps a request body at 4.5 MB, and the text is all the scoring needs.
 * pdf.js is loaded only when a big file is picked, so normal pages stay light.
 */

/** Files above this are read in the browser instead of uploaded (keeps us under Vercel's 4.5 MB cap). */
export const DIRECT_UPLOAD_BYTES = 4 * 1024 * 1024;
/** Pages read in the browser; matches the server's cap. */
export const MAX_PAGES = 10;

export interface PdfText {
  text: string;
  pageCount: number;
}

export async function readPdfText(file: File): Promise<PdfText> {
  const pdfjs = await import("pdfjs-dist");
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  }
  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({ data });
  const doc = await task.promise;
  try {
    const pages: string[] = [];
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      // Keep line breaks: pdf.js marks the end of a line with hasEOL.
      pages.push(content.items.map((it) => ("str" in it ? it.str + (it.hasEOL ? "\n" : "") : "")).join(""));
      page.cleanup();
    }
    return { text: pages.join("\n").trim(), pageCount: doc.numPages };
  } finally {
    void task.destroy();
  }
}
