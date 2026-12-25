import { useState } from 'react'
import {
  LibraryBig,
  BookOpen,
  Bookmark,
  ChevronDown,
  ArrowUp,
  Search,
  LayoutGrid,
  List,
  Sparkles,
  ArrowUpRight,
  LoaderCircle,
  MessagesSquare,
  Upload,
  ChevronRight,
} from 'lucide-react'
import { classics, type Book, type Visit, type Question } from './data'

export function Cover({ b }: { b: Book }) {
  const i = classics.findIndex((x) => x.classic === b.classic)
  return (
    <div className={'cover c' + i}>
      <div className="jacket">
        {i < 0 && (
          <>
            <BookOpen size={26} />
            <b>{b.title}</b>
            <small>{b.author}</small>
          </>
        )}
      </div>
    </div>
  )
}

export function timeAgo(timestamp: string) {
  const delta = Math.max(0, (Date.now() - Date.parse(timestamp)) / 60000)
  if (delta < 1) return 'Just now'
  if (delta < 60) return Math.floor(delta) + ' min ago'
  if (delta < 1440) return Math.floor(delta / 60) + ' hr ago'
  return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function Questions({ rows, show }: { rows: Question[]; show: (q: Question) => void }) {
  return (
    <div className="rows">
      {rows.map((q) => (
        <button key={q.id} className="entry" onClick={() => show(q)}>
          <span className="entryIcon">
            <MessagesSquare size={19} />
          </span>
          <span className="grow">
            <b>{q.question}</b>
            {q.sources[0] && (
              <small>
                {q.sources[0].title} · Page {q.sources[0].page}
              </small>
            )}
          </span>
          <small>{timeAgo(q.created_at)}</small>
          <ChevronRight size={17} />
        </button>
      ))}
      {!rows.length && <p className="empty">Your questions and cited answers will appear here.</p>}
    </div>
  )
}

type Props = {
  name: string
  books: Book[]
  visits: Visit[]
  marks: Visit[]
  questions: Question[]
  busy: boolean
  open: (b: Book, page: number) => void
  ask: (s: string, id: string) => void
  save: (b: Book, page: number) => void
  history: () => void
  show: (q: Question) => void
  upload?: () => void
}
export default function Library({
  name,
  books,
  visits,
  marks,
  questions,
  busy,
  open,
  ask,
  save,
  history,
  show,
  upload,
}: Props) {
  const [scope, setScope] = useState('')
  const [term, setTerm] = useState('')
  const [question, setQuestion] = useState('')
  const [list, setList] = useState(false)
  const filtered = books.filter((b) =>
    (b.title + ' ' + b.author).toLowerCase().includes(term.trim().toLowerCase()),
  )
  return (
    <>
      <section className="hero">
        <img src="/companion.svg" alt="" />
        <div className="welcome">
          <h1>
            Welcome back, <span>{name}!</span>
          </h1>
          <p>What would you like to learn today?</p>
          <form
            className="ask"
            onSubmit={(e) => {
              e.preventDefault()
              if (question.trim()) ask(question, scope)
            }}
          >
            <Sparkles className="spark" size={22} />
            <input
              aria-label="Ask your books"
              maxLength={500}
              required
              placeholder="Ask a question about your books…"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
            />
            <label className="scope">
              <LibraryBig size={17} />
              <span>{books.find((b) => b.id === scope)?.title || 'All books'}</span>
              <ChevronDown size={15} />
              <select
                aria-label="Choose a book"
                value={scope}
                onChange={(e) => setScope(e.target.value)}
              >
                <option value="">All books</option>
                {books.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title}
                  </option>
                ))}
              </select>
            </label>
            <button className="primary" disabled={busy || !books.length} aria-label="Ask question">
              {busy ? <LoaderCircle className="spin" /> : <ArrowUp size={23} />}
            </button>
          </form>
        </div>
      </section>
      <div className="sectionTitle">
        <h2>
          My library <span className="count">{books.length}</span>
        </h2>
        <div className="actions">
          {upload && (
            <button className="primary" onClick={upload}>
              <Upload size={16} />
              Add books
            </button>
          )}
          <label className="search">
            <Search size={18} />
            <input
              type="search"
              placeholder="Search books"
              aria-label="Search books"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
            />
          </label>
          <div className="toggle">
            {[LayoutGrid, List].map((Icon, i) => (
              <button
                key={i}
                onClick={() => setList(!!i)}
                aria-label={i ? 'List view' : 'Grid view'}
                aria-pressed={list === !!i}
              >
                <Icon size={18} />
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className={'books ' + (list ? 'list' : '')}>
        {filtered.map((b) => {
          const page = visits.find((v) => v.book_id === b.id)?.page || 0
          const pct = Math.round((page / b.pages) * 100)
          const saved = marks.some((v) => v.book_id === b.id && v.page === (page || 1))
          return (
            <article className="card" key={b.id}>
              <button
                className="cardOpen"
                aria-label={'Read ' + b.title}
                onClick={() => open(b, page || 1)}
              >
                <Cover b={b} />
                <div className="details">
                  <div className="description">
                    <h3 title={b.title}>{b.title}</h3>
                    <p>{b.author}</p>
                  </div>
                  <div className="progress">
                    <div>
                      <span>{page ? 'Page ' + page + ' of ' + b.pages : b.pages + ' pages'}</span>
                      <b>{pct}%</b>
                    </div>
                    <div className="track">
                      <div style={{ width: pct + '%' }} />
                    </div>
                  </div>
                </div>
              </button>
              <button
                className={'mark ' + (saved ? 'saved' : '')}
                aria-label={(saved ? 'Remove bookmark for ' : 'Bookmark ') + b.title}
                onClick={() => save(b, page || 1)}
              >
                <Bookmark size={18} fill={saved ? 'currentColor' : 'none'} />
              </button>
            </article>
          )
        })}
      </div>
      {!filtered.length && (
        <p className="empty">
          {books.length
            ? 'No books match your search.'
            : upload
              ? 'Add a searchable PDF or import the classics to get started.'
              : 'Your teacher hasn’t shared any books yet.'}
        </p>
      )}
      <div className="sectionTitle">
        <h2>Recent questions</h2>
        {!!questions.length && (
          <button onClick={history} className="blue">
            View all <ArrowUpRight size={16} />
          </button>
        )}
      </div>
      <Questions rows={questions.slice(0, 3)} show={show} />
    </>
  )
}
