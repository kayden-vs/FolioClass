import { useState, useEffect, useRef } from 'react'
import {
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Volume2,
  Square,
  Sparkles,
  LoaderCircle,
  ArrowUp,
  BookOpen,
} from 'lucide-react'
import { ai, getPDF, getText, requireActiveBook, speech, type Book, type Question } from './data'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { segments } from './search'

export type Location = { book: Book; page: number }
type Open = (b: Book, page: number, q?: Question) => void

function Listen({ text, label }: { text: string; label: string }) {
  const [playing, setPlaying] = useState(false)
  const [message, setMessage] = useState('')
  const serial = useRef(0)
  const [audio] = useState(() => new Audio())
  const release = useRef(() => {})
  function stop() {
    serial.current++
    audio.pause()
    release.current()
    window.speechSynthesis?.cancel()
    setPlaying(false)
  }
  useEffect(() => {
    setMessage('')
    return stop
  }, [text])
  async function play() {
    window.dispatchEvent(new Event('fc:stop'))
    const run = ++serial.current
    setPlaying(true)
    setMessage('')
    let device = !ai
    for (const part of segments(text)) {
      if (serial.current !== run) return
      if (!device) {
        try {
          const blob = await speech(part)
          if (serial.current !== run) return
          const url = URL.createObjectURL(blob.slice(0, blob.size, 'audio/wav'))
          try {
            await new Promise<void>((resolve, reject) => {
              release.current = resolve
              const el = audio
              el.src = url
              el.onended = () => resolve()
              el.onerror = reject
              el.play().catch(reject)
            })
          } finally {
            URL.revokeObjectURL(url)
          }
          continue
        } catch {
          device = true
        }
      }
      if (serial.current !== run) return
      setMessage(ai ? 'Using device voice. AI audio unavailable.' : 'Device voice')
      try {
        await new Promise<void>((resolve, reject) => {
          release.current = resolve
          const voice = new SpeechSynthesisUtterance(part)
          voice.lang = 'en-US'
          voice.onend = () => resolve()
          voice.onerror = reject
          window.speechSynthesis.speak(voice)
        })
      } catch {
        if (serial.current === run) setMessage('No voice available on this device.')
        break
      }
    }
    if (serial.current === run) setPlaying(false)
  }
  useEffect(() => {
    window.addEventListener('fc:stop', stop)
    return () => window.removeEventListener('fc:stop', stop)
  }, [])
  return (
    <div className="voice">
      <button className="soft" onClick={playing ? stop : play} disabled={!text}>
        {playing ? <Square size={15} /> : <Volume2 size={17} />}
        {playing ? 'Stop' : label}
      </button>
      {message && <small>{message}</small>}
    </div>
  )
}

export function Answer({ q, books, open }: { q: Question; books: Book[]; open: Open }) {
  return (
    <div className="answer">
      <div className="bubble">{q.question}</div>
      <b className="row blue">
        <Sparkles size={18} />
        {q.extract ? 'Matching excerpt' : 'Folio AI'}
      </b>
      <p>{q.answer}</p>
      {q.sources.map((s) => {
        const book = books.find((b) => b.id === s.book_id)
        return (
          <button
            className="citation"
            key={s.book_id + s.page}
            title={book ? s.content : 'This book has been removed from the library.'}
            disabled={!book}
            onClick={() => book && open(book, s.page, q)}
          >
            <BookOpen size={17} />
            <span>{s.title}</span>
            <b>{book ? 'p. ' + s.page : 'Removed'}</b>
          </button>
        )
      })}
      <Listen text={q.answer} label="Listen to answer" />
    </div>
  )
}
export function Reader({
  location,
  open,
  q,
  books,
  ask,
  busy,
  back,
  backLabel,
  save,
  saved,
}: {
  location: Location
  open: Open
  q: Question | null
  books: Book[]
  ask: (s: string, id: string) => void
  busy: boolean
  back: () => void
  backLabel: string
  save: () => void
  saved: boolean
}) {
  const { book: b, page } = location
  const [doc, setDoc] = useState<PDFDocumentProxy>()
  const [pages, setPages] = useState<string[]>([])
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [question, setQuestion] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  const paper = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let closed = false
    let pdf: PDFDocumentProxy | undefined
    async function load() {
      await requireActiveBook(b.id)
      if (closed) return
      if (b.classic) {
        const t = await getText(b)
        if (!closed) setPages(t)
      } else {
        const { openPDF } = await import('./pdf')
        pdf = await openPDF(await getPDF(b))
        if (!closed) setDoc(pdf)
        else await pdf.loadingTask.destroy()
      }
    }
    load().catch((e) => setError(e.message))
    return () => {
      closed = true
      void pdf?.loadingTask.destroy()
    }
  }, [b.id])
  useEffect(() => {
    setText(pages[page - 1] || '')
    if (paper.current) paper.current.scrollTop = 0
    if (!doc) return
    let closed = false
    let render: { cancel: () => void } | undefined
    const draw = async () => {
      const { textOf } = await import('./pdf')
      const p = await doc.getPage(page)
      const content = await textOf(p)
      const el = canvas.current
      if (!el || closed) return
      setText(content)
      const viewport = p.getViewport({ scale: 1550 / p.getViewport({ scale: 1 }).width })
      el.width = viewport.width
      el.height = viewport.height
      const task = p.render({ canvas: el, viewport })
      render = task
      await task.promise
    }
    draw().catch((e) => {
      if (!closed) setError(e.message)
    })
    return () => {
      closed = true
      render?.cancel()
    }
  }, [page, doc, pages])
  const excerpt = q?.sources.find((s) => s.book_id === b.id && s.page === page)?.content.trim()
  const start = excerpt ? text.indexOf(excerpt) : -1
  useEffect(() => {
    if (start >= 0) paper.current?.querySelector('mark')?.scrollIntoView({ block: 'nearest' })
  }, [start, page])
  const go = (n: number) => {
    if (n >= 1 && n <= b.pages) open(b, n, q || undefined)
  }
  return (
    <>
      <div className="readerTitle row">
        <button onClick={back}>
          <ArrowLeft size={19} />
          {backLabel}
        </button>
        <i />
        <b>{b.title}</b>
      </div>
      <div className="reader">
        <section className="panel">
          <div className="toolbar">
            <div className="row">
              <button aria-label="Previous page" disabled={page === 1} onClick={() => go(page - 1)}>
                <ChevronLeft />
              </button>
              <input
                aria-label="Page number"
                key={page}
                type="number"
                min="1"
                max={b.pages}
                defaultValue={page}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur()
                }}
                onBlur={(e) => {
                  const n = e.currentTarget.valueAsNumber
                  if (Number.isInteger(n)) go(n)
                  e.target.value = String(page)
                }}
              />
              <span>of {b.pages}</span>
              <button
                aria-label="Next page"
                disabled={page === b.pages}
                onClick={() => go(page + 1)}
              >
                <ChevronRight />
              </button>
            </div>
            <Listen text={text} label="Read aloud" />
            <button aria-label={saved ? 'Remove bookmark' : 'Bookmark page'} onClick={save}>
              <Bookmark color="#285df5" fill={saved ? '#285df5' : 'none'} size={20} />
            </button>
          </div>
          <div ref={paper} className={'paper ' + (b.classic ? '' : 'pdf')}>
            {error ? (
              <p>{error}</p>
            ) : b.classic ? (
              <>
                {start >= 0 && excerpt ? (
                  <>
                    {text.slice(0, start)}
                    <mark>{excerpt}</mark>
                    {text.slice(start + excerpt.length)}
                  </>
                ) : (
                  text
                )}
              </>
            ) : (
              <canvas ref={canvas} />
            )}
          </div>
        </section>
        <section className="panel assistant">
          <h3>
            <Sparkles size={20} />
            Ask this book
          </h3>
          <div className="conversation">
            {busy ? (
              <div className="row">
                <LoaderCircle className="spin" />
                Searching the text…
              </div>
            ) : q ? (
              <Answer q={q} books={books} open={open} />
            ) : (
              <p>
                Ask a question about <strong>{b.title}</strong> to find a passage and open its page.
              </p>
            )}
          </div>
          <form
            className="ask"
            onSubmit={(e) => {
              e.preventDefault()
              if (question.trim()) {
                ask(question, b.id)
                setQuestion('')
              }
            }}
          >
            <input
              aria-label="Ask this book"
              placeholder="Ask a question…"
              maxLength={500}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
            />
            <button className="primary" disabled={busy || !question.trim()} aria-label="Ask">
              <ArrowUp />
            </button>
          </form>
        </section>
      </div>
    </>
  )
}
