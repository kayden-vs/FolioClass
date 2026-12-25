import { useState } from 'react'
import { Upload, X, RefreshCw, BookOpen, ChevronRight, LoaderCircle } from 'lucide-react'
import { classics, publish, type Data, type Book, type Question } from './data'
import { Questions, timeAgo } from './Library'

function count(n: number, noun: string) {
  return n + ' ' + noun + (n === 1 ? '' : 's')
}

export function Activity({
  data,
  refresh,
  show,
  open,
}: {
  data: Data
  refresh: () => void
  show: (q: Question) => void
  open: (b: Book, p: number) => void
}) {
  const students = data.profiles.filter((p) => p.role === 'student')
  const [selected, setSelected] = useState('')
  const student = students.find((p) => p.id === selected) || students[0]
  const visits = data.visits.filter((v) => v.user_id === student?.id)
  const questions = data.questions.filter((q) => q.user_id === student?.id)
  return (
    <>
      <div className="sectionTitle">
        <h1>Class activity</h1>
        <button className="soft" onClick={refresh}>
          <RefreshCw size={16} />
          Refresh
        </button>
      </div>
      {student ? (
        <div className="activity">
          <aside className="panel">
            <h3>Students</h3>
            {students.map((s) => (
              <button
                className={s === student ? 'active' : ''}
                key={s.id}
                onClick={() => setSelected(s.id)}
              >
                <span className="avatar">{s.name.charAt(0)}</span>
                {s.name}
                <ChevronRight size={16} />
              </button>
            ))}
          </aside>
          <div>
            <h2>{student.name}</h2>
            <p>
              {count(new Set(visits.map((v) => v.book_id)).size, 'book')} opened ·{' '}
              {count(visits.length, 'distinct page')} viewed · {count(questions.length, 'question')}
            </p>
            <h3>Reading activity</h3>
            <div className="rows">
              {data.books.map((b) => {
                const opened = visits.filter((v) => v.book_id === b.id)
                if (!opened.length) return null
                return (
                  <details key={b.id}>
                    <summary>
                      {b.title}
                      <small>
                        {count(opened.length, 'page')} viewed · Last opened page {opened[0].page} ·{' '}
                        {timeAgo(opened[0].created_at)}
                      </small>
                    </summary>
                    <div className="pageLinks">
                      {opened.map((v) => (
                        <button
                          key={v.page}
                          className="soft"
                          title={new Date(v.created_at).toLocaleString()}
                          onClick={() => open(b, v.page)}
                        >
                          Page {v.page}
                        </button>
                      ))}
                    </div>
                  </details>
                )
              })}
              {!visits.length && <p className="empty">No pages opened yet.</p>}
            </div>
            <h3>Questions asked</h3>
            <Questions rows={questions} show={show} />
          </div>
        </div>
      ) : (
        <p className="empty">No students enrolled yet.</p>
      )}
    </>
  )
}

export function UploadBooks({
  books,
  close,
  refresh,
}: {
  books: Book[]
  close: () => void
  refresh: () => Promise<void>
}) {
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [author, setAuthor] = useState('')
  const [title, setTitle] = useState('')
  const missing = classics.filter((c) => !books.some((b) => b.classic === c.classic))
  async function submit(samples = false) {
    setError('')
    setBusy('Preparing books…')
    try {
      if (samples) {
        for (const { title, author, classic } of missing)
          await publish({ title, author, classic }, null, setBusy)
      } else {
        for (const file of files) {
          await publish(
            {
              title:
                (files.length === 1 ? title.trim() : '') ||
                file.name.replace(/\.pdf$/i, '').slice(0, 180),
              author: author.trim() || 'Class reading',
              classic: null,
            },
            file,
            setBusy,
          )
          setFiles((prev) => prev.filter((f) => f !== file))
        }
      }
      await refresh()
      close()
    } catch (e) {
      setError((e as Error).message)
      await refresh().catch(() => {})
    } finally {
      setBusy('')
    }
  }
  return (
    <div className="overlay">
      <section className="panel modal" role="dialog" aria-label="Add books">
        <button className="close" aria-label="Close" disabled={!!busy} onClick={close}>
          <X />
        </button>
        <h2>Add books</h2>
        <p>
          Choose one or more searchable PDFs, up to 50 MB each. Keep this window open while
          indexing.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <input
            type="file"
            aria-label="Choose PDFs"
            accept="application/pdf,.pdf"
            multiple
            disabled={!!busy}
            onChange={(e) => {
              const list = Array.from(e.target.files || [])
              setFiles(list)
              setTitle(list[0]?.name.replace(/\.pdf$/i, '') || '')
            }}
          />
          {files.length === 1 && (
            <label>
              Title
              <input value={title} maxLength={180} onChange={(e) => setTitle(e.target.value)} />
            </label>
          )}
          <label>
            Author
            <input
              value={author}
              maxLength={120}
              placeholder="Optional"
              onChange={(e) => setAuthor(e.target.value)}
            />
          </label>
          {error && <p role="alert">{error}</p>}
          {busy ? (
            <p className="row blue" role="status">
              <LoaderCircle className="spin" />
              {busy}
            </p>
          ) : (
            <>
              <button className="primary" disabled={!files.length}>
                <Upload size={18} />
                Upload to library
              </button>
              {!!missing.length && (
                <button type="button" className="soft" onClick={() => submit(true)}>
                  <BookOpen size={18} />
                  Import {count(missing.length, 'sample book')}
                </button>
              )}
            </>
          )}
        </form>
      </section>
    </div>
  )
}
