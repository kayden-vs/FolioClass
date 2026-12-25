import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  LibraryBig,
  History,
  Bookmark,
  ChartNoAxesColumn,
  ChevronRight,
  LoaderCircle,
  X,
} from 'lucide-react'
import {
  ai,
  db,
  ask,
  currentUser,
  load,
  setBookRemoved,
  same,
  track,
  at,
  type Profile,
  type Book,
  type Data,
  type Question,
} from './data'
import Library, { Questions, Cover } from './Library'
import { Login, Account, Brand } from './Account'
import { Answer, Reader, type Location } from './Reader'
import { Activity, UploadBooks } from './Teacher'
import '@fontsource-variable/inter'
import '@fontsource-variable/manrope'
import './style.css'

function App() {
  const [user, setUser] = useState<Profile | null>()
  const [data, setData] = useState<Data>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [screen, setScreen] = useState('Library')
  const [reader, setReader] = useState<Location>()
  const [q, setQ] = useState<Question | null>(null)
  const [upload, setUpload] = useState(false)
  const report = (e: unknown) => setError((e as Error).message || 'Unable to connect. Try again.')
  async function refresh() {
    const next = await load()
    setData(next)
    setReader((current) =>
      next.books.some((b) => b.id === current?.book.id && !b.removed) ? current : undefined,
    )
  }
  async function login() {
    const profile = await currentUser()
    if (profile) await refresh()
    setUser(profile)
    setError('')
  }
  useEffect(() => {
    login().catch((e) => {
      report(e)
      setUser(null)
    })
    const subscription = db?.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        setUser(null)
        setData(undefined)
      }
    })
    return () => subscription?.data.subscription.unsubscribe()
  }, [])
  useEffect(() => {
    document.title = 'FolioClass · ' + (reader?.book.title || screen)
  }, [reader, screen])
  useEffect(() => {
    if (!user) return
    const sync = () => {
      if (!document.hidden) refresh().catch(report)
    }
    document.addEventListener('visibilitychange', sync)
    return () => document.removeEventListener('visibilitychange', sync)
  }, [user])
  if (user === undefined)
    return (
      <div className="empty">
        <LoaderCircle className="spin" />
      </div>
    )
  if (!user || !data)
    return <Login login={() => login().then(() => navigate('Library'))} initialError={error} />
  const teacher = user.role === 'teacher'
  const books = data.books.filter((book) => !book.removed)
  const bookIds = new Set(books.map((b) => b.id))
  const marks = data.bookmarks.filter((v) => v.user_id === user.id && bookIds.has(v.book_id))
  const visits = data.visits.filter((v) => bookIds.has(v.book_id))
  const questions = data.questions.filter((v) => v.user_id === user.id)
  const tabs = [
    ['Library', LibraryBig],
    ['Bookmarks', Bookmark],
    ['History', History],
    ...(teacher ? [['Class activity', ChartNoAxesColumn] as const] : []),
  ] as const
  function navigate(tab: string) {
    setScreen(tab)
    setReader(undefined)
    setQ(null)
    setError('')
    window.scrollTo(0, 0)
    if (tab === 'Class activity') refresh().catch(report)
  }
  async function record(b: Book, page: number, save = false) {
    if (!user) return
    const v = at(user, b, page)
    const table = save ? 'bookmarks' : 'visits'
    const remove = save && marks.some((x) => same(x, v))
    try {
      await track(table, v, remove)
      setData((d) => {
        if (!d) return d
        const rows = d[table].filter((x) => !same(x, v))
        if (!remove) rows.unshift(v)
        return { ...d, [table]: rows }
      })
    } catch (e) {
      report(e)
    }
  }
  function open(book: Book, page: number, question?: Question) {
    setReader({ book, page })
    setQ(question || null)
    setError('')
    if (!reader) window.scrollTo(0, 0)
    void record(book, page)
  }
  function show(question: Question) {
    const s = question.sources.find((source) => bookIds.has(source.book_id))
    const book = books.find((b) => b.id === s?.book_id)
    if (book && s) open(book, s.page, question)
    else setQ(question)
  }
  async function submit(text: string, id: string) {
    if (!user || !data || busy) return
    setError('')
    setBusy(true)
    try {
      const result = await ask(user, text.trim(), id, books)
      setData((d) => (d ? { ...d, questions: [result, ...d.questions] } : d))
      show(result)
    } catch (e) {
      report(e)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <header>
        <div className="wrap">
          <button onClick={() => navigate('Library')}>
            <Brand />
          </button>
          <nav>
            {tabs.map(([label, Icon]) => (
              <button
                key={label}
                aria-current={screen === label ? 'page' : undefined}
                onClick={() => navigate(label)}
              >
                <Icon size={19} />
                {label}
              </button>
            ))}
          </nav>
          <Account
            user={user}
            refresh={() => refresh().catch(report)}
            signOut={async () => {
              if (db) await db.auth.signOut()
              else localStorage.setItem('fc:user', 'out')
              navigate('Library')
              setUser(null)
              setData(undefined)
            }}
          />
        </div>
      </header>
      <main className="wrap">
        {error && (
          <div role="alert" className="error">
            {error}
            <button onClick={() => setError('')}>
              <X size={18} />
            </button>
          </div>
        )}
        {reader ? (
          <Reader
            key={reader.book.id}
            location={reader}
            books={books}
            open={open}
            back={() => navigate(screen)}
            backLabel={screen}
            q={q}
            ask={submit}
            busy={busy}
            saved={marks.some((x) => x.book_id === reader.book.id && x.page === reader.page)}
            save={() => record(reader.book, reader.page, true)}
          />
        ) : screen === 'Library' ? (
          <Library
            books={books}
            visits={visits.filter((v) => v.user_id === user.id)}
            marks={marks}
            questions={questions}
            busy={busy}
            name={user.name.split(' ')[0]}
            open={open}
            ask={submit}
            save={(b, p) => record(b, p, true)}
            show={show}
            history={() => navigate('History')}
            upload={teacher ? () => setUpload(true) : undefined}
            removedBooks={teacher ? data.books.filter((b) => b.removed) : []}
            onRemovalChange={
              teacher
                ? async (id, removed) => {
                    await setBookRemoved(id, removed)
                    await refresh()
                  }
                : undefined
            }
          />
        ) : screen === 'History' ? (
          <>
            <h1>Question history</h1>
            <Questions rows={questions} show={show} />
          </>
        ) : screen === 'Bookmarks' ? (
          <>
            <h1>Bookmarks</h1>
            <div className="rows">
              {marks.map((m) => {
                const b = books.find((x) => x.id === m.book_id)
                return (
                  b && (
                    <div className="row" key={b.id + m.page}>
                      <button className="entry" onClick={() => open(b, m.page)}>
                        <Cover b={b} />
                        <span className="grow">
                          <b>{b.title}</b>
                          <small>
                            Page {m.page} of {b.pages}
                          </small>
                        </span>
                        <ChevronRight size={18} />
                      </button>
                      <button
                        className="blue"
                        aria-label="Remove bookmark"
                        onClick={() => record(b, m.page, true)}
                      >
                        <Bookmark fill="currentColor" size={18} />
                      </button>
                    </div>
                  )
                )
              })}
              {!marks.length && (
                <p className="empty">
                  Save a page using the bookmark icon in your library or reader.
                </p>
              )}
            </div>
          </>
        ) : (
          teacher && (
            <Activity
              data={{ ...data, books, visits }}
              show={show}
              open={open}
              refresh={() => refresh().catch(report)}
            />
          )
        )}
        {!reader && q && (
          <div className="overlay">
            <section className="panel modal">
              <button className="close" aria-label="Close" onClick={() => setQ(null)}>
                <X />
              </button>
              <Answer q={q} books={books} open={open} />
            </section>
          </div>
        )}
        {teacher && upload && (
          <UploadBooks books={data.books} refresh={refresh} close={() => setUpload(false)} />
        )}
        {!db && (
          <footer>
            Local demo · {ai ? 'Groq connected' : 'Keyword search'} · Switch roles in your profile
          </footer>
        )}
      </main>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
