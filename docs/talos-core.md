# Talos customer platform

The feature branch starts at `73b22e3` on `feature/model-ready-chat`. That branch includes the private retrieval RPC, MiniLM embedding client, three-mode calculator and protected mock chat. Its search UI already includes the pagination released separately on main. The combined staging branch includes the staff console at `/admin/` and the existing operations panel in the authenticated retrieval workspace. Open `/preview.html` for the staging entry points.

The read-only database audit found `public.agras_documents`, `public.agras_passages` and `agras_private.customer_corpus`. The two public tables had RLS enabled. The new migration adds a private application schema and one service-role RPC. The existing index, ownership checks and Supabase Auth are reused.

## Request path

1. The Shopify iframe loads `/assistant.html` from the Vercel application. It generates a 256-bit conversation key and keeps it in tab-scoped session storage when available. Reload restores up to twenty completed turns. A lost key starts a new conversation.
2. `POST /api/core` validates size, content type, message, action and idempotency UUID. HMACs identify the session and network in PostgreSQL. When a caller supplies a Supabase bearer token the backend verifies it with Auth and binds the session to that user. Guest-to-account merging requires a separate identity-linking flow.
3. A short database transaction loads the conversation, checks quotas, rejects simultaneous turns in one session and leases processing to a request. Completed retries replay the stored response. The same UUID with different input is rejected. The time boundary for monthly accounting is UTC.
4. The orchestrator extracts requirements and diagnostic fields, selects tools and builds a bounded response. Calculator interactions stay in the browser. Choosing **Use these assumptions in chat** recomputes the result on the server and records the assumptions. The calculator reproduces recorded public-site examples. Its payback adjustment is inferred from observed outputs and needs confirmation from Talos.
5. Customer support uses operator-reviewed public checks matched to aircraft, warning and firmware. Their order and outcomes are stored server-side. The customer catalog reads approved aircraft from the product database. The browser demo uses sample aircraft. Approved FAQs supply general public evidence. Chat stores source identifiers. The existing owner workbench still sends locally computed MiniLM vectors and the caller's bearer token to the owner-only hybrid RPC. It can fall back to keyword retrieval. Private passage contents never enter the shopper or hosted model path.
6. An optional compatible model selects an ID from up to three approved public facts for ambiguous general questions. The server resolves that ID to reviewed text and a source. The provider receives a limited question and fixed factual choices. It has no tool execution authority. Deterministic replies cover intake, navigation, ROI, safety, unavailable integrations and handoffs. English and Spanish templates are included. Approved diagnostic step text is shown in its reviewed language.
7. One finish transaction writes structured state, reply, timing, usage and any consented handoff. An unknown billing outcome retains its reservation. The frontend accepts only version 1 and allowlisted component shapes. Text uses DOM text nodes. Images and links use registered IDs or validated public source URLs. Unknown payloads show a recoverable error.

## Contracts and entry points

| Entry | Consumer and contract |
| --- | --- |
| `/assistant.html` | Responsive iframe widget. Each normal turn uses JSON with `message`, `requestId` (UUID v4), optional `locale`, and a 64-hex `X-Talos-Session` header. |
| `POST /api/core` | Returns `{version,intent,content,components,citations,actions,state}`. Requesting `application/x-ndjson` returns progress and a final validated envelope. A completed replay can return ordinary JSON. |
| Conversation actions | `{op:"resume"}`, `{requestId,feedback:1|-1}`, diagnostic outcomes with the active step key, calculator snapshots, or an offered handoff with explicit consent. A handoff can include one PNG, JPEG or PDF up to 256 KiB. |
| `POST /api/retrieve` | Existing authenticated owner-only evidence API. Owner identity and document access are enforced by the original database RPC. Optional metrics contain counts, mode and latency. |
| `POST /api/core-admin` | Existing Supabase access token plus a server-side admin user-ID allowlist. Operations include `overview`, `config`, `tool`, `evaluation`, `review` and `attachment`. |
| `mountTalosOperations(root,getToken)` | Reusable authenticated console panel. Pass a getter for the current Supabase access token. The core API is same-origin. A separately hosted console needs a same-origin authenticated proxy or explicit origin integration. |
| `/chat-preview.html` and `/api/chat-preview` | Existing explicitly labeled mock entry points remain available under their original flag. |

`public/talos-contract.mjs` is the executable version 1 component contract shared by server and widget. The receipt contains a limited customer-visible state projection. The server owns full diagnostic state, requirements, preferences, calculator inputs, evidence IDs, executed tool names and escalation status. A client-provided history or state cannot grant permissions.

## Development configuration

Use repository root for Vercel functions and `public/` for static assets. Node 22 is tested. In a disposable PostgreSQL 17 database, run the staged migration `supabase/migrations/20261204010000_talos_core.sql`. It expects the Supabase roles `anon`, `authenticated` and `service_role`. CI creates those roles in an empty Postgres service. Select a nonproduction project for staging and set the public retrieval workspace's project configuration separately if testing private indexing there.

| Variable | Purpose |
| --- | --- |
| `TALOS_CORE_ENABLED` | Enable the new API with `true` in the intended environment. Default disabled. |
| `TALOS_SUPABASE_URL`, `TALOS_PUBLISHABLE_KEY` | Platform database and Auth endpoint. Set the URL and publishable key explicitly for staging. The core also accepts the staff console’s `TALOS_SUPABASE_PUBLISHABLE_KEY`. The legacy public cloud configuration supplies the defaults. |
| `TALOS_SERVICE_KEY` | Server-only Supabase service credential for the platform RPC. The core also accepts the staff console’s `TALOS_SUPABASE_SERVICE_ROLE_KEY`. Both APIs should point at the same staging project. |
| `TALOS_SESSION_SECRET` | Stable high-entropy server secret of at least 32 characters. Rotation invalidates current session lookups. |
| `TALOS_ADMIN_IDS` | Comma-separated Supabase user UUIDs authorized for operational data and settings. |
| `TALOS_APPROVED_PLAYBOOKS` | JSON array of reviewed public procedures. Each entry has `id, model, firmware, error, title, steps` and a registered `source` or approved public `url`. Use `firmware:"all"` only for explicitly firmware-independent guidance. Optional `image:{url,alt}` supports a reviewed technical image or diagram. A step can be a string or an object with `text`, `firstPage`, and optional `lastPage`. Optional `aliases` list reviewed phrases or codes. Ambiguous matches go to staff. Empty by default. |
| `TALOS_PUBLIC_FACTS` | Reviewed general answers with unique `id`, keywords in `tags`, English `en`, Spanish `es`, public source `url` and optional `model`. Public sources are restricted to configured Talos and DJI hosts. |
| `TALOS_PAID_AUTHORIZED` | Independent deployment-level paid-call gate. Leave unset until the operator has authorized billable usage. The database model switch also defaults off. |
| `TALOS_MODEL_KEY` | Optional server-only provider credential. |
| `TALOS_ECONOMY_MODEL`, `TALOS_ADVANCED_MODEL` | JSON with `model,input,cached,output` and optional HTTPS `endpoint`. Rates are USD per million tokens. Set actual contracted rates for the selected model. Both profiles use the compatible chat-completions protocol. A provider factory can supply another implementation of `prepare(question,options)`. |
| `ENABLE_MOCK_CHAT` | Existing independent mock preview switch. |

For a Shopify development theme, embed the HTTPS preview origin with an iframe. Replace the example hostname with the actual Vercel preview.

```html
<iframe title="Ask Talos" src="https://YOUR-PREVIEW.vercel.app/assistant.html"
  style="width:100%;height:min(760px,85dvh);border:0"
  referrerpolicy="no-referrer" loading="lazy"></iframe>
```

Validate Vercel preview protection, allowed framing origins and the actual Shopify theme's CSP together. The browser test uses a cross-origin shop fixture. A real Shopify account or order token exchange still needs integration.

## Cost controls and operations

The staged configuration starts at a $25 monthly model cap. The ledger uses integer microdollars. Every prospective call reserves a conservative upper estimate using serialized input bytes plus framing allowance, the configured rates and a 48-token completion limit. Settlement uses reported input, cached input and completion tokens. These figures are calculated spend at the configured prices. Provider invoices still require reconciliation. Unknown or timed-out usage consumes the reservation until investigated. The model path uses a stable prompt prefix and accounts for automatic provider cache hits when reported. Short requests may earn zero cache hits.

The shared public lookup contains only fixed, reviewed answers indexed by literal public questions. Conversation, admin and retrieval responses use private no-store headers. Dynamic customer inputs and private retrieval results have no shared response cache. Budget denial, bad model output and provider errors fall back to reviewed content or a clarifying question. Internet search is unavailable. A retry after an ambiguous provider call cannot create a second paid reservation for that turn.

A database row lock serializes budget and quota decisions across serverless instances. Initial quotas are 30 accepted turns per network per minute, 100 per session per day and 250 per principal per day. Anonymous principals are scoped to their conversation. Events at 50%, 80% and 100% appear in the admin panel. Overview includes confirmed and reserved spend, recent turns, gaps, timings, tool availability, feedback, safety events, aggregated owner retrieval metrics, evaluation counts and handoffs. Admins can adjust cap, routing and tool availability, review cases and download a submitted attachment. Enter evaluation totals through the admin API using `{op:"evaluation",total,passed}` after scoring a private fixture set. The fixture passages stay private.

At one $20 Vercel Pro seat and one $25 Supabase Pro base subscription, the illustrative baseline is $45/month. A $25 model allowance gives a $70 planning envelope before hosting overages, additional seats, taxes or other vendors. Existing account commitments may already cover the baseline. This is a cost scenario, not an observed bill. Sources: https://vercel.com/pricing and https://supabase.com/pricing.

## Validation and release work

Run `node --test test/*.test.mjs tools/*.test.mjs` for the Node suite. The feature branch workflow also applies the migration to a disposable PostgreSQL 17 service, exercises role access, leases, replay and settlement, then opens the real widget in Chrome. The browser harness uses a local HTTP adapter for Vercel and the actual SQL RPC. It checks concurrent reservations, mobile and desktop layout, local calculator changes, streaming, save-to-chat, consented handoff, reload and embedded use. It uses no production data or hosted AI.

Production dependencies still open:

- Have Talos approve a representative technical playbook set, product fit rules, translated copy, financing destinations and calculator assumptions. Approve aircraft source records before making them available to the customer catalog. A missing or empty approval list presents a sales contact.
- Provide Shopify customer-account authorization and a verified customer-to-order mapping for live orders. Live inventory and pricing need commerce integrations. Configure the Zoho account, provider field mappings and worker for external delivery. The staff console guide documents the queue, provider configuration and reconciliation process.
- Verify a signed-in staging staff member can see, update and audit a consented handoff in the appropriate CRM queue. Add production retention, case-review ownership, attachment scanning and a notification destination. Image/PDF attachments are for human review. The system does not send them to a vision provider.
- Measure support coverage, retrieval precision, concurrency and real hosting and token consumption on staging. The global lock favors simple accounting at initial volume. Budget alerts are available in-console. External alert delivery and invoice matching need an operational owner.
- Apply the migration to the intended environment, configure scopes and credentials, and validate Vercel, Shopify and Supabase together before a production rollout.

On the deployed alpha, the home page opens customer chat. Management lives at `/admin/` and links to the existing owner workbench for uploads and sync. The Vercel Supabase integration must point at Talos CB. Its production environment uses the integrated Supabase credentials and keeps paid calls independently gated. Set `TALOS_ALPHA_ENABLED=false` to disable this automatic connection. Keep staff MFA and corpus-owner access separate.
