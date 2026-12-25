import * as pdf from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
pdf.GlobalWorkerOptions.workerSrc = worker

export async function openPDF(file: Blob) {
  return pdf.getDocument({ data: await file.arrayBuffer() }).promise
}
export async function textOf(page: pdf.PDFPageProxy) {
  const text = await page.getTextContent()
  return text.items
    .map((x) => ('str' in x ? x.str + (x.hasEOL ? '\n' : ' ') : ''))
    .join('')
    .trim()
}
export async function extract(file: Blob, progress: (s: string) => void) {
  const doc = await openPDF(file)
  try {
    if (doc.numPages > 2000) throw Error('Please split this PDF into books of up to 2,000 pages.')
    const pages = []
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i)
      pages.push(await textOf(page))
      page.cleanup()
      progress('Reading page ' + i + ' of ' + doc.numPages)
    }
    if (!pages.some(Boolean)) throw Error('No text found. Use a searchable PDF or run OCR first.')
    return pages
  } finally {
    await doc.loadingTask.destroy()
  }
}
