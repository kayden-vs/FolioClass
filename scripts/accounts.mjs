// Run once on a new linked project, after applying migrations. No admin key is written to disk.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
const ref = readFileSync('supabase/.temp/project-ref', 'utf8').trim()
const host = 'https://' + ref + '.supabase.co'
const run = process.platform === 'win32' ? 'supabase.cmd' : 'supabase'
const keys = JSON.parse(
  execFileSync(run, ['projects', 'api-keys', '--remote=' + ref, '--reveal', '--output', 'json'], {
    encoding: 'utf8',
  }),
)
const publicKey =
  keys.find((k) => k.type === 'publishable')?.api_key ||
  keys.find((k) => k.name === 'anon')?.api_key
const privateKey =
  keys.find((k) => k.type === 'secret')?.api_key ||
  keys.find((k) => k.name === 'service_role')?.api_key
if (!publicKey || !privateKey) throw Error('Missing project keys')
const config = 'VITE_SUPABASE_URL=' + host + '\nVITE_SUPABASE_PUBLISHABLE_KEY=' + publicKey + '\n'
if (!existsSync('.env.local')) writeFileSync('.env.local', config, { mode: 0o600, flag: 'wx' })
else if (readFileSync('.env.local', 'utf8') !== config)
  throw Error('Check your existing .env.local before continuing')
const db = createClient(host, privateKey, {
  auth: { persistSession: false, autoRefreshToken: false },
})
const file = '.env.demo-logins'
if (!existsSync(file)) {
  const login = ['student', 'teacher']
    .map(
      (role) =>
        role.toUpperCase() +
        '_EMAIL=' +
        role +
        '@folioclass.example\n' +
        role.toUpperCase() +
        '_PASSWORD=' +
        randomBytes(16).toString('base64url') +
        '\n',
    )
    .join('')
  writeFileSync(file, login, { mode: 0o600, flag: 'wx' })
}
process.loadEnvFile(file)
for (const [role, name] of [
  ['student', 'Maya Patel'],
  ['teacher', 'James Wilson'],
]) {
  const email = process.env[role.toUpperCase() + '_EMAIL']
  const password = process.env[role.toUpperCase() + '_PASSWORD']
  const { error } = await db.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { role },
    user_metadata: { name },
  })
  if (error && error.code !== 'email_exists') throw error
  console.log(role, error ? 'already exists, unchanged' : 'created')
}
console.log('Private credentials in ' + file + '. Do not publish or commit them.')
