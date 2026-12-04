# Agras hybrid retrieval

Serve public/ at the existing agras-support-demo.vercel.app origin to reuse the agras-support-index IndexedDB. The original keyword search is available before cloud sign-in. The public folder is the Vercel deployment root.

1. Apply supabase/migrations/001_hybrid.sql in the intended Supabase project. The migration expects pgvector in the extensions schema, as in the standard Supabase configuration.
2. Set the project URL and the public publishable key in public/cloud-config.mjs. Never put a service-role key here. Configure the site URL or allowed redirect URL in Supabase Auth for the exact Vercel origin and enable email sign-in. The first successful email verification creates the demo user.
3. Deploy public/ to the existing Vercel project. From the Chrome profile with the saved extracts, sign in by email and choose Sync saved passages. Each document commits atomically and completed versions are skipped on retry. The file bytes stay local. The signed-in user's passage text, citations, OCR flags and embeddings are stored in Supabase.
4. Search from any browser signed in as that same user. The first search downloads the quantized MiniLM model. Embeddings run on-device in small batches. Each passage has short overlapping embedding windows and returns its original parent passage. SQL combines full-text and cosine rank with reciprocal rank fusion. The client reranks by lexical evidence, exact phrases, similarity and model compatibility.
5. After syncing the entire corpus, use Compare 20 searches in the original Chrome profile. The downloaded JSON shows the local baseline and hybrid results for every query. Three questions are previously tuned regression checks. The remaining questions are evaluation prompts based on this collection. For the radar and USB regression checks, the export also records citation and unnecessary secondary-result counts. Review other returned pages when judging answer completeness. The comparison is not a measure of generated-answer quality.

The index is private to each signed-in Supabase user. Reranking thresholds are initial settings and require validation on the actual corpus. This implementation serves retrieved evidence and does not generate customer-facing answers.

## Private retrieval development

Open the dev preview, sign into the account that owns the manuals, and use **Test AI retrieval**. It returns source passages and page locations for inspection. The backend accepts POST /api/retrieve with the signed-in user's Supabase bearer token. The browser can supply the existing MiniLM query embedding for hybrid retrieval. When the model download is unavailable, the endpoint can search by keywords. No hosted answer model or model-provider key is required.

For an image-based table whose PDF text contains just the document title, reimport that PDF on dev, review the extracted rows against the displayed original, then sync. Check quantities and units on the saved passage as well as its retrieval rank.

Run the regression tests with Node 20 or newer:

    node --test test/*.test.mjs tools/*.test.mjs

To score new retrieval results, keep the case definitions and ranked passages private and run:

    node tools/evaluate-retrieval.mjs cases.json ranks.json

## Talos customer platform

The unified widget is available at `/assistant.html`. The existing authenticated workspace hosts an operations panel, and `/api/core-admin` exposes its versioned contract. See [platform setup, costs, test coverage and release dependencies](docs/talos-core.md).

## Talos AI Admin Console

Open `/admin/?demo=1` for the sample workspace. Staff can open CRM in `/admin/` to review customer handoffs. See [the staging setup and delivery guide](docs/talos-admin.md).
