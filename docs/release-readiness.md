# Talos alpha completion checklist

Updated December 4, 2026. Scope is drones only. Public chatbot and staff Management share Talos CB.

## Implemented before external API connection

- Live chatbot controls now write the actual runtime configuration with administrator/MFA checks, a reason, concurrent-edit protection and before/after history. Tool switches, monthly model budget and pause/resume affect the deployed chatbot. History can load a prior snapshot for review and explicit reapplication. Arbitrary model prompt/temperature drafts remain inactive.
- The new-turn gate checks pause under the same database lock as the ledger before accepting a turn. In-flight requests can finish; private manual retrieval and chat-history reads remain available.
- Chat activity shows the latest 100 actual turns, answers, feedback, support gaps and timing to administrators. Calculated confirmed/reserved model cost is shown beside live controls. Provider invoice matching and external alerts remain pending.
- Support drafts can be archived/restored without deleting or revoking publications. Publishing a draft records its publication ID and subsequent revisions update that procedure, with independent draft/publication version checks.
- `node tools/check-alpha.mjs` performs read-only deployment checks without submitting chat or calling an AI provider.

## Earlier release

- Management → Drone catalog reads only aircraft records, displays source-backed specifications, and lets an administrator edit names, approve, or revoke listings. Saving rejects a changed review snapshot and records before/after values with the reviewer. Sales can read. Anonymous and ordinary signed-in clients cannot call the privileged RPC. Source specification editing and new product ingestion are not included.
- Knowledge Base supports unfinished staff-only playbook drafts, version checks, and an administrator review form before publication. Drafts never enter the public chatbot query. The existing publication validation, source/page requirements, conflict checks, history and revocation remain in force.
- Knowledge Base → Manage manuals contains upload, extraction review, sync, inventory and retrieval. It preserves the existing local index and owner-only cloud permissions. Owner email sign-in returns to the Manuals page and cannot create arbitrary new accounts. No private manual is automatically published.
- Launch readiness reads live counts for staff, aircraft, published procedures, drafts and queued handoffs. It lists external integration and operator-review work without claiming those checks passed. Shopify iframe snippet is available there.
- CI now runs on direct main pushes and checks generated admin files against their sources, in addition to Node, SQL and browser regressions.

## Verified

85 Node tests and eleven disposable PostgreSQL-compatible SQL fixtures passed locally. Tests cover unauthorized callers, sales approval rejection, mandatory review, optimistic concurrency, approval/revocation reaching the customer catalog, audit history and drafts staying private. These tests use synthetic data and no paid AI. Isolated browser tests also verified runtime form submission, saving an incomplete draft, archiving it and finding it in the archive. This does not substitute for a signed-in production test.

The prior live chatbot test reached the live queue as request #2. Signed-in staff UI verification remains blocked on the first staff account. The live database had zero active staff and zero published playbooks, with 13 pending drones before this release. No product or safety content was approved on behalf of Talos.

## Remaining work in order

| Priority | Work | Dependency / completion evidence |
|---|---|---|
| P0 | Activate first staff administrator with MFA | Owner signs in and explicitly activates. Open CRM request #2, update its status and verify the audit. |
| P0 | Review first 2–3 aircraft | Verify names and all displayed specifications against source listings. Approve in Drone catalog, then verify comparison in live chat. Never approve parts. |
| P0 | Publish initial support coverage | Talos technician supplies/reviews public procedures, exact model/firmware/warning and page citations. Admin publishes. Test matching, ambiguity, escalation and revocation in live chat. |
| P0 | Verify manual upload end to end | Corpus owner uploads a harmless test manual, reviews extraction, syncs and retrieves a known sentence. Confirm existing manuals remain present. Add the Manuals URL to Auth redirect allowlist if needed. |
| P0 | Validate ROI assumptions | Business owner signs off on costs, labor assumptions, financing links and inferred payback adjustment. Keep assumptions visible; do not claim savings are guaranteed. |
| P1 | Shopify installation | Store/theme access, install iframe in a theme, validate mobile layout, framing/CSP and host interaction. Snippet alone is not an installed integration. |
| P1 | Live order lookup | Implement verified customer identity and order ownership mapping, provider adapter, timeouts and privacy tests. Never look up an arbitrary customer's orders by unverified email. |
| P1 | Zoho delivery | Configure private credentials and field mapping, run worker, test authorized synthetic lead and support delivery, retries/reconciliation and duplicate prevention. No outbound delivery was run in this release. |
| P1 | Advanced model configuration | Live tool switches, model enablement and budget are connected. Arbitrary prompt, temperature, model and retrieval-setting drafts still need a designed activation path if these controls are required. |
| P1 | Optional paid provider | Configure model, rates, secret and independent authorization gate. Verify budget caps, fallbacks and billing reconciliation before enabling paid traffic. Deterministic alpha does not require this. |
| P1 | Production operations | Assign case owners and response times. Define retention/deletion, scan attachments before opening, set alerts, error monitoring, backups and rollback procedure. Enable leaked-password protection if supported by the current Supabase plan. |
| P1 | Release acceptance | Run signed-in desktop/mobile tests, private-vs-public isolation checks, real theme embedding, concurrency/load tests and representative retrieval evaluations. Verify CI on main and deployment checks. |
| P2 | Product data lifecycle | Add safe source-specification editing, source-history and ingestion review tooling, live inventory/pricing freshness and source history. |
| P2 | Support workflow polish | Coverage reporting by model and firmware, translation review and richer staff notifications. |

## Relevant implementation

- `admin/src/console.mts`: Drone catalog, drafts, launch readiness and embedded Manuals.
- `admin/src/server.mts`: authenticated request validation and RPC routing.
- `supabase/migrations/20261204233530_staff_release_tools.sql`: role checks, review audit, optimistic concurrency and staff-only draft storage.
- `public/admin/documents.html`, `document-import.mjs`, `documents.css`: integrated import/retrieval screen using the established extraction implementation.
- `public/cloud.mjs`: owner sign-in redirect and sync flow.
- `test/staff-release.test.mjs`, `test/staff-release.sql`: new API and database regression coverage.

A deployed screen is not a completed external integration. Remaining approvals and live acceptance must be recorded before calling the app production-ready.

## Additional implementation

- `supabase/migrations/20261204234536_live_runtime_controls.sql`: staff runtime changes, settings history, atomic chat pause gate and linked draft workflow.
- `test/live-runtime.test.mjs`, `test/live-runtime.sql`, `test/draft-workflow.sql`: permission, pause, stale-write, paid-gate, archive and publication-link regressions.
- `tools/check-alpha.mjs`: safe deployment preflight.

## Architecture review

See [the reconciled production plan](production-plan.md) for the original requirements, current gaps, dependency-ordered sprint and production release gates. The latest pass adds automatic aircraft re-review after source/spec changes, excludes unknown-capacity aircraft from spraying recommendations, and adds deployed browser security headers.
