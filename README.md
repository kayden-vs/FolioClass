# FolioClass

[Live app](https://kayden-vs.github.io/FolioClass/) · [62-second demo video](https://github.com/kayden-vs/FolioClass/raw/main/docs/FolioClass.mp4) · [Captions](docs/FolioClass.vtt) · [Reader screenshot](docs/reader.png) · [Teacher dashboard](docs/activity.png)

FolioClass answers questions about classroom books and opens the page that supports each answer. Students can hear the answer or the full page read aloud. Teachers can follow a student’s question back to the same passage and see which pages the student opened.

## Demo accounts

Both accounts work on the [live sign-in page](https://kayden-vs.github.io/FolioClass/). No local setup or API key is required.

| Role | Email | Password |
| --- | --- | --- |
| Student | `student@folioclass.example` | `Y8lmgJ_ZTcMVX00ZXOvcCQ` |
| Teacher | `teacher@folioclass.example` | `TY69zFdh4BNpRZ7tR5knIQ` |

> This is a shared public demo. Questions, reading activity and uploaded books are visible to other people using these accounts. Only non-sensitive material suitable for public sharing belongs in the demo.

## Walkthrough

| Role | Action | Expected result |
| --- | --- | --- |
| Student | In **Library**, select *Alice’s Adventures in Wonderland* and ask “What does the White Rabbit take out of its waistcoat pocket?” | The answer identifies a watch. The reader opens page 2 and highlights the passage. |
| Student | Select **Listen to answer** or **Read aloud**. | The first button narrates the answer. The second reads the open page. |
| Student | Bookmark the page, then open **History**. | The saved page appears in **Bookmarks**. The question in **History** reopens its answer and source. |
| Teacher | After signing out of the student account, sign in as the teacher and open **Class activity**. Select the student and the White Rabbit question. | The dashboard shows the student’s page visits and questions. The selected question opens the same cited page. |
| Teacher | In **Library**, select **Add books** and choose one or more searchable PDFs. | Each book becomes available to students once indexing finishes. PDF citations open the original page, including any cover pages in the count. |
| Teacher | Select the trash icon on a book and confirm **Remove book**. To undo, expand **Removed books** below the library and select **Restore**. | Removal hides the book from the class and excludes it from AI search. The file, index, bookmarks and progress are retained for restoration. Previous answers stay in History. |

The video shows three 200-page reading editions with **600 pages and 1,600 indexed passages**. The live classroom also includes a 225-page science PDF, which demonstrates the upload and PDF reading flow.

![Student library showing book selection, search and reading progress](docs/library.png)

## How retrieval works

The frontend uses React, TypeScript, Vite and PDF.js. A single [Supabase Edge Function](supabase/functions/study/index.ts) handles indexing, questions and narration. The [database migration](supabase/migrations/20261225000000_classroom.sql) defines the retrieval query and access policies.

1. **Indexing.** PDF.js extracts text in the browser. [The splitter](src/search.ts) keeps passages within page boundaries, with up to 1,150 characters per passage and 110 characters of overlap. Supabase Storage holds the original PDF in a private bucket. The function generates 384-dimensional GTE-small embeddings in batches and verifies the passage count before publishing the book.
2. **Retrieval.** The function embeds the question once. PostgreSQL combines pgvector cosine similarity with English full-text search using reciprocal rank fusion. A book selection limits both searches to that title. **All books** searches the entire published library.
3. **Answers and citations.** [Groq](supabase/functions/study/groq.ts) receives the question and up to six passages. The model returns an answer and passage numbers. The function resolves those numbers to stored book and page references, removes duplicates and rejects invalid references. If none remain, the app reports insufficient evidence. The first valid citation opens automatically.
4. **Narration.** Groq Orpheus generates audio in short segments. Device speech provides a fallback when the hosted voice is unavailable.

Supabase Auth identifies each account. Admin-controlled roles and row-level security restrict uploads to teachers and keep student activity separate by account. Teachers can review class activity. Bookmarks belong to the signed-in account.

## Verification

| Check | Coverage |
| --- | --- |
| [Browser test](tests/browser.mjs) | Generates three 200-page PDFs, uploads them in local mode, retrieves a unique passage on page 175 and checks bookmarks, history, teacher review and mobile layout. |
| [Unit tests](tests/core.test.mjs) | Check page boundaries, retrieval across books, narration segment lengths and rejection of invalid citations. |
| [SQL checks](tests/access.sql) | Exercise role isolation and book-scoped retrieval in a disposable database with the migration applied. |

## Limits and data handling

- The app targets English text. Each PDF can contain up to 2,000 pages and 50 MB. Image-only scans need OCR before upload. Indexing runs while the upload tab stays open and can take several minutes.
- The progress bar tracks the last page opened. **Class activity** counts distinct pages viewed and records the latest visit to each. These measures do not establish comprehension. The question feed loads the latest 500 visible questions.
- Groq processes questions, retrieved passages and text selected for narration. Model answers can contain errors even when the page reference is valid. Supabase and Groq usage limits apply.

<details>
<summary><strong>Local preview and test commands</strong></summary>

Node.js 26 and npm were used for development.

```sh
npm ci
npm run dev
```

With no environment files, the preview uses browser storage, keyword search, quoted excerpts and device speech. The profile menu switches demo roles. The hosted app uses Supabase and Groq for the full retrieval and generation flow.

```sh
npm test
npm run check:edge
npm run build
npx playwright install chromium
npm run test:browser
```

The browser test also accepts an installed Chromium executable through `CHROMIUM_PATH`.

</details>

<details>
<summary><strong>Independent Supabase deployment</strong></summary>

Each Supabase project represents one classroom. A fresh deployment requires a new project, a [Groq API key](https://console.groq.com/keys) and access to [Orpheus English](https://console.groq.com/playground?model=canopylabs%2Forpheus-v1-english). The following commands assume a local `.env` containing only `GROQ_API_KEY` and the new project reference in place of `YOUR_PROJECT_REF`.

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

The [account script](scripts/accounts.mjs) writes public connection settings to `.env.local` and generates separate passwords in `.env.demo-logins`. Existing accounts remain unchanged. The admin key stays in memory. Environment files and private credentials stay out of Git.

The teacher’s **Add books** dialog includes an option to import the sample editions. The [Pages workflow](.github/workflows/pages.yml) uses the repository variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Groq and Supabase service credentials stay on the server.

</details>

## Sources

The [sample editions](scripts/classics.mjs) reflow public-domain texts from Project Gutenberg into stable pages for citations. The titles are [Twenty Thousand Leagues Under the Sea](https://www.gutenberg.org/ebooks/164), [Pride and Prejudice](https://www.gutenberg.org/ebooks/1342) and [Alice’s Adventures in Wonderland](https://www.gutenberg.org/ebooks/11).

The interface draws inspiration from [Dumroo](https://dumroo.ai/) and its [public app screenshots](https://play.google.com/store/apps/details?id=com.dumrooai.dumroo). FolioClass uses original branding, AI-generated covers and synthetic narration.
