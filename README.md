# FolioClass

[Open the classroom](https://kayden-vs.github.io/FolioClass/) · [Watch the narrated demo](https://github.com/kayden-vs/FolioClass/raw/main/docs/FolioClass.mp4) · [Captions](docs/FolioClass.vtt) · [Reader](docs/reader.png) · [Teacher view](docs/activity.png)

Ask a question across a classroom library and jump to the page that supports the answer. Students can listen to a passage, bookmark it, or reopen a previous question. Teachers can add PDFs and review individual students’ questions and page visits.

![The three-book student library](docs/library.png)

## Try it

The hosted classroom requires an account. Demo passwords are shared privately. For a quick local preview, use Node 26 and npm.

```sh
npm ci
npm run dev
```

With no environment files the app opens a sample student library. Use the profile menu to switch roles. That mode stores data in this browser and uses keyword matching, quoted excerpts and device speech. Adding only a Groq key to the local `.env` enables generation and narration through a loopback development server. The full configuration below uses Supabase Auth, Storage, pgvector and the deployed Edge Function.

Try asking “What does the White Rabbit take out of its waistcoat pocket?” The reader should open page 2 of the sample edition. Play the answer, bookmark the page, then sign in as the teacher and open **Class activity**. Select the same question to inspect its source.

## How a question reaches the right page

1. A teacher selects searchable PDFs. PDF.js extracts text a page at a time in the browser. Each passage keeps the PDF page number. A passage is at most 1,150 characters and overlaps its neighbor by 110 characters within a page.
2. The original PDF goes into a private Storage bucket. The authenticated `study` Edge Function checks the teacher role, embeds passages using Supabase’s built-in English GTE-small model, and writes 384-dimensional vectors. Small concurrent batches split on retry. The book becomes visible to students after the last batch verifies the passage count.
3. At question time the function embeds the query once. PostgreSQL combines vector similarity and English full-text matches with reciprocal rank fusion, optionally scoped to one book. Only six candidate passages go to Groq.
4. Groq runs `openai/gpt-oss-20b`. The function maps the returned source numbers back to retrieved pages, drops invalid IDs and duplicates, and abstains if no cited passage remains. A valid page reference can still contain a model mistake. Follow the citation to check the answer.
5. The first source opens automatically. The reader highlights the source excerpt in the sample editions and renders the original page for uploaded PDFs. Groq Orpheus reads answers and pages in short segments, with device speech as a fallback.

The teacher sees distinct pages opened and the most recent visit to each, plus questions and answers. A page visit does not establish comprehension. The library progress bar represents the last page opened. The question feed loads the latest 500 visible questions.

## Set up a separate classroom

Use a new Supabase project. The schema models one classroom per project. Roles come from admin-controlled app metadata. A public signup alone grants no membership. Row-level security limits student reads to the shared library and their own activity. Teachers can review class activity. Bookmarks stay private.

1. Create a [Groq key](https://console.groq.com/keys). Review [Orpheus English model terms](https://console.groq.com/playground?model=canopylabs%2Forpheus-v1-english) for the account that owns it. Set `GROQ_API_KEY` in a local `.env` file containing **only** that variable.
2. Install dependencies and run the commands below from the project root. Replace `YOUR_PROJECT_REF` with the new project reference.

```sh
npm ci
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase db push --remote
npx supabase secrets set --env-file .env
npx supabase functions deploy study --use-api
npm run setup:accounts
npm run dev
```

3. The account script uses the linked project’s admin key in memory. It writes the public connection settings to `.env.local` and generates two random passwords in `.env.demo-logins`. Keep these files out of Git. It leaves existing accounts unchanged.
4. Sign in as the teacher and choose **Add books**. Import the sample editions or upload PDFs you have permission to use. Keep the tab open until indexing finishes. Use the account menu to refresh another open session.
5. To deploy a fork, enable GitHub Actions in Pages settings and add the two values from `.env.local` as repository variables named `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Trigger **Publish FolioClass**. Never expose service keys or Groq credentials in the frontend.

## Checks

```sh
npm test
npm run check:edge
npm run build
npx playwright install chromium
npm run test:browser
```

The browser test generates three 200-page PDFs, uploads them in local mode, finds a unique passage on page 175, and checks bookmarks, history, role switching, teacher review and mobile overflow. Set `CHROMIUM_PATH` to use an installed browser. [SQL checks](tests/access.sql) exercise role isolation and scoped retrieval in a disposable migrated test database.

## Scope and data

- The hosted demo contains three 200-page reading editions with 1,600 indexed passages. Their public-domain texts come from Project Gutenberg's [Twenty Thousand Leagues Under the Sea](https://www.gutenberg.org/ebooks/164), [Pride and Prejudice](https://www.gutenberg.org/ebooks/1342) and [Alice’s Adventures in Wonderland](https://www.gutenberg.org/ebooks/11). The [edition script](scripts/classics.mjs) reflows text for stable sample citations. PDF uploads retain their original page order, including covers.
- The upload limit is 50 MB per PDF and 2,000 pages. Scanned pages need OCR first. The project targets English books. Indexing is browser-driven and may take several minutes. An interrupted tab can leave an unpublished draft.
- The app sends questions and retrieved passages to Groq, along with text selected for narration. Use sample material and fictional users for evaluation. Groq and Supabase quotas apply.
- The interface draws on [Dumroo](https://dumroo.ai/) and its [public app screenshots](https://play.google.com/store/apps/details?id=com.dumrooai.dumroo). FolioClass has its own branding, illustrations and AI-generated covers. The demo includes synthetic narration.
