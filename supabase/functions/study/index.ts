import { createClient } from 'npm:@supabase/supabase-js@2.121.0'
import { answer, narrate } from './groq.ts'

declare const Supabase: {
  ai: { Session: new (name: string) => { run: (text: string, opts: object) => Promise<number[]> } }
}
const model = new Supabase.ai.Session('gte-small')
const embed = (text: string) => model.run(text, { mean_pool: true, normalize: true })
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
})
const key = Deno.env.get('GROQ_API_KEY') || ''
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (data: unknown, status = 200) => Response.json(data, { headers, status })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers })
  if (req.method !== 'POST') return json({ error: 'POST required' }, 405)
  try {
    const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
    if (!token) return json({ error: 'Sign in first.' }, 401)
    const {
      data: { user },
    } = await db.auth.getUser(token)
    if (!user) return json({ error: 'Session expired. Sign in again.' }, 401)
    const { data: profile } = await db.from('profiles').select('role').eq('id', user.id).single()
    if (!profile) return json({ error: 'Class membership required.' }, 403)
    const { action, book_id, question, parts, start, final, input } = await req.json()
    if (action === 'index') {
      if (profile.role !== 'teacher') return json({ error: 'Teachers only.' }, 403)
      const { data: book } = await db.from('books').select('pages,ready').eq('id', book_id).single()
      if (!book) return json({ error: 'Unknown book.' }, 404)
      if (book.ready) return json({ ready: true })
      if (
        !Number.isInteger(start) ||
        start < 0 ||
        !Array.isArray(parts) ||
        !parts.length ||
        parts.length > 12
      )
        return json({ error: 'Invalid batch.' }, 400)
      const rows = []
      for (const { page, content } of parts) {
        if (
          !Number.isInteger(page) ||
          page < 1 ||
          page > book.pages ||
          typeof content !== 'string' ||
          !content.trim() ||
          content.length > 1300
        )
          return json({ error: 'Invalid passage.' }, 400)
        rows.push({
          book_id,
          seq: start + rows.length,
          page,
          content,
          embedding: await embed(content),
        })
      }
      await db.from('chunks').upsert(rows).throwOnError()
      if (final) {
        const { count } = await db
          .from('chunks')
          .select('seq', { count: 'exact', head: true })
          .eq('book_id', book_id)
          .throwOnError()
        if (count !== start + rows.length)
          return json({ error: 'Some passages are missing. Retry indexing.' }, 409)
        await db.from('books').update({ ready: true }).eq('id', book_id).throwOnError()
      }
      return json({ ready: !!final })
    }
    if (action === 'speak') {
      const audio = await narrate(key, input)
      return new Response(audio.body, {
        headers: { ...headers, 'Content-Type': 'application/octet-stream' },
      })
    }
    if (
      action !== 'ask' ||
      typeof question !== 'string' ||
      !question.trim() ||
      question.length > 500
    )
      return json({ error: 'Enter a question of up to 500 characters.' }, 400)
    const { data } = await db
      .rpc('retrieve', { q: question, v: await embed(question), scope: book_id || null })
      .throwOnError()
    const result = await answer(key, question, data)
    const { data: row } = await db
      .from('questions')
      .insert({ user_id: user.id, book_id: book_id || null, question, ...result })
      .select()
      .single()
      .throwOnError()
    return json(row)
  } catch (err) {
    console.error(err instanceof Error ? err.name : 'Study request failed')
    const message =
      err instanceof Error && /^(Groq|Set GROQ|Invalid narration)/.test(err.message)
        ? err.message
        : 'Study service unavailable. Please retry.'
    return json({ error: message }, 502)
  }
})
