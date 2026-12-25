import { createClient } from '@supabase/supabase-js'
import type { Passage } from '../supabase/functions/study/groq'
import { rank, splitPages, terms } from './search'

export type Profile = { id: string; name: string; role: 'teacher' | 'student' }
export type Book = {
  id: string
  title: string
  author: string
  classic: number | null
  pages: number
  removed?: boolean
}
export type Visit = { user_id: string; book_id: string; page: number; created_at: string }
export type Question = {
  id: string
  user_id: string
  book_id: string | null
  question: string
  answer: string
  sources: Passage[]
  created_at: string
  extract?: boolean
}
export type Data = {
  books: Book[]
  visits: Visit[]
  bookmarks: Visit[]
  questions: Question[]
  profiles: Profile[]
}
const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
if (Boolean(url) !== Boolean(key)) throw Error('Set both Supabase variables in .env')
export const db = url ? createClient(url, key) : null
export const ai = !!db || !!import.meta.env.LOCAL_AI
export const demoUsers: Profile[] = [
  { id: 'maya', name: 'Maya Patel', role: 'student' },
  { id: 'james', name: 'James Wilson', role: 'teacher' },
]
export const classics: Book[] = [
  {
    id: 'sea',
    title: 'Twenty Thousand Leagues Under the Sea',
    author: 'Jules Verne',
    classic: 164,
    pages: 200,
  },
  { id: 'pride', title: 'Pride and Prejudice', author: 'Jane Austen', classic: 1342, pages: 200 },
  {
    id: 'alice',
    title: 'Alice’s Adventures in Wonderland',
    author: 'Lewis Carroll',
    classic: 11,
    pages: 200,
  },
]
const ago = (minutes: number) => new Date(Date.now() - minutes * 60000).toISOString()
const seed: Data = {
  books: classics,
  profiles: demoUsers,
  visits: classics.map((b, i) => ({
    user_id: 'maya',
    book_id: b.id,
    page: [64, 112, 38][i],
    created_at: ago(100 + i * 10),
  })),
  bookmarks: [],
  questions: [],
}

function read(): Data {
  return JSON.parse(localStorage.getItem('fc:data') || 'null') || seed
}
function write(data: Data) {
  localStorage.setItem('fc:data', JSON.stringify(data))
}
export async function currentUser() {
  if (!db)
    return demoUsers.find((u) => u.id === (localStorage.getItem('fc:user') ?? 'maya')) || null
  const {
    data: { session },
  } = await db.auth.getSession()
  if (!session) return null
  const { data, error } = await db.from('profiles').select().eq('id', session.user.id).maybeSingle()
  if (error) throw error
  if (!data) throw Error('Ask your teacher to activate your classroom account.')
  return data as Profile
}
export async function load(): Promise<Data> {
  if (!db) return read()
  const client = db
  async function all(table: string) {
    const rows = []
    for (let offset = 0; ; offset += 500) {
      const { data } = await client
        .from(table)
        .select()
        .order('created_at', { ascending: false })
        .order('user_id')
        .order('book_id')
        .order('page')
        .range(offset, offset + 499)
        .throwOnError()
      rows.push(...data)
      if (data.length < 500) return rows
    }
  }
  const [books, visits, bookmarks, questions, profiles] = await Promise.all([
    db.from('books').select().eq('ready', true).order('created_at').throwOnError(),
    all('visits'),
    all('bookmarks'),
    db
      .from('questions')
      .select()
      .order('created_at', { ascending: false })
      .limit(500)
      .throwOnError(),
    db.from('profiles').select().throwOnError(),
  ])
  return {
    books: books.data,
    visits,
    bookmarks,
    questions: questions.data,
    profiles: profiles.data,
  }
}
export async function setBookRemoved(id: string, removed: boolean) {
  if (db) {
    // Returning one row makes a rejected or stale update an error in the UI.
    await db.from('books').update({ removed }).eq('id', id).select('id').single().throwOnError()
    return
  }
  if ((await currentUser())?.role !== 'teacher') throw Error('Teachers only.')
  const data = read()
  const book = data.books.find((b) => b.id === id)
  if (!book) throw Error('This book is no longer available.')
  book.removed = removed
  write(data)
}

// A stale tab can still have a library card and a cached PDF after removal.
// Check the current book record once per reader session, before using either file format.
export async function requireActiveBook(id: string) {
  const active = db
    ? (
        await db
          .from('books')
          .select('id')
          .eq('id', id)
          .eq('ready', true)
          .eq('removed', false)
          .maybeSingle()
          .throwOnError()
      ).data
    : read().books.find((book) => book.id === id && !book.removed)
  if (!active)
    throw Error('This book is no longer available. Refresh the library to see current books.')
}
export function at(user: Profile, b: Book, page: number): Visit {
  return { user_id: user.id, book_id: b.id, page, created_at: ago(0) }
}
export function same(a: Visit, b: Visit) {
  return a.user_id === b.user_id && a.book_id === b.book_id && a.page === b.page
}
export async function track(table: 'visits' | 'bookmarks', v: Visit, remove = false) {
  if (!db) {
    const d = read()
    d[table] = d[table].filter((x) => !same(x, v))
    if (!remove) d[table].unshift(v)
    write(d)
  } else if (remove) {
    await db
      .from(table)
      .delete()
      .match({ user_id: v.user_id, book_id: v.book_id, page: v.page })
      .throwOnError()
  } else if (table === 'visits') await db.from(table).upsert(v).throwOnError()
  else await db.from(table).insert(v).throwOnError()
}

async function edge(body: Record<string, unknown>) {
  if (!db) {
    const r = await fetch('/local-ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!r.ok) throw Error(await r.text())
    return body.action === 'speak' ? r.blob() : r.json()
  }
  const { data, error } = await db.functions.invoke('study', { body })
  if (error) {
    const detail = await error.context?.json?.().catch(() => null)
    throw Error(detail?.error || detail?.message || error.message)
  }
  return data
}
export const speech = (input: string): Promise<Blob> => edge({ action: 'speak', input })

type LocalBook = { file: Blob; pages: string[] }
function localPDF(id: string, value?: LocalBook): Promise<LocalBook> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('FolioClass', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('pdfs')
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const tx = req.result.transaction('pdfs', value ? 'readwrite' : 'readonly')
      const store = tx.objectStore('pdfs')
      const task = value ? store.put(value, id) : store.get(id)
      tx.oncomplete = () => {
        req.result.close()
        resolve(value || task.result)
      }
      tx.onabort = () => reject(tx.error)
    }
  })
}
export async function getPDF(b: Book) {
  if (!db) return (await localPDF(b.id)).file
  const { data, error } = await db.storage.from('library').download(b.id + '.pdf')
  if (error) throw error
  return data
}
export async function getText(book: Book): Promise<string[]> {
  if (!book.classic) return (await localPDF(book.id)).pages
  const r = await fetch('./books/' + book.classic + '.json')
  if (!r.ok) throw Error('Book unavailable.')
  return r.json()
}
export async function ask(
  user: Profile,
  question: string,
  scope: string,
  books: Book[],
): Promise<Question> {
  const body = { action: 'ask', question, book_id: scope || null }
  if (db) return edge(body)
  const parts = await Promise.all(
    books
      .filter((b) => !scope || scope === b.id)
      .map(async (b) =>
        splitPages(await getText(b)).map((p) => ({ ...p, book_id: b.id, title: b.title })),
      ),
  )
  const passages = rank(parts.flat(), question)
  const found = passages[0]
  const sentence = found?.content.split(/(?<=[.?!])\s+/).sort((a, b) => score(b) - score(a))[0]
  function score(line: string) {
    return terms(question).filter((t) => line.toLowerCase().includes(t)).length
  }
  const result = ai
    ? await edge({ ...body, passages })
    : {
        extract: true,
        answer: sentence
          ? '“' + sentence.slice(0, 500) + '”'
          : 'No matching passage found. Try a keyword from the text.',
        sources: found ? [{ ...found, content: sentence.slice(0, 260) }] : [],
      }
  const q: Question = {
    ...body,
    ...result,
    user_id: user.id,
    id: crypto.randomUUID(),
    created_at: ago(0),
  }
  const d = read()
  d.questions.unshift(q)
  write(d)
  return q
}
export async function publish(
  info: Pick<Book, 'title' | 'author' | 'classic'>,
  file: File | null,
  progress: (s: string) => void,
) {
  const id = crypto.randomUUID()
  if (file && file.size > 52428800) throw Error('PDF exceeds 50 MB.')
  const pages = file
    ? await (await import('./pdf')).extract(file, progress)
    : await getText({ ...info, id, pages: 200 })
  const book = { ...info, id, pages: pages.length }
  if (!db) {
    if (file) await localPDF(id, { file, pages })
    const d = read()
    d.books.push(book)
    write(d)
    return
  }
  const client = db
  const parts = splitPages(pages)
  const bucket = client.storage.from('library')
  progress('Uploading ' + info.title)
  await client.from('books').insert(book).throwOnError()
  try {
    if (file) {
      const { error } = await bucket.upload(id + '.pdf', file, { contentType: 'application/pdf' })
      if (error) throw error
    }
    // Keep each embedding job under Edge CPU limits. Split a costly batch on retry.
    const batchSize = 2
    let completed = 0
    async function send(start: number, end: number): Promise<void> {
      for (let attempt = 0; ; attempt++) {
        try {
          await edge({
            action: 'index',
            book_id: id,
            start,
            parts: parts.slice(start, end),
            final: end === parts.length,
          })
          completed += end - start
          progress('Indexing ' + info.title + ' · ' + completed + ' / ' + parts.length)
          return
        } catch (err) {
          if (attempt === 1 && end - start > 1) {
            const mid = Math.floor((start + end) / 2)
            await send(start, mid)
            return send(mid, end)
          }
          if (attempt === 3) throw err
          await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt))
        }
      }
    }
    // The final batch publishes the book, so it must run last.
    const last = Math.floor((parts.length - 1) / batchSize) * batchSize
    let next = 0
    let failure: unknown
    async function worker() {
      while (!failure && next < last) {
        const start = next
        next += batchSize
        try {
          await send(start, start + batchSize)
        } catch (err) {
          failure = err
        }
      }
    }
    await Promise.all(Array.from({ length: 6 }, worker))
    if (failure) throw failure
    await send(last, parts.length)
  } catch (error) {
    if (file) await bucket.remove([id + '.pdf'])
    await client.from('books').delete().eq('id', id).eq('ready', false)
    throw error
  }
}
