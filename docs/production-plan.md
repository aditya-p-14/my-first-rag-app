# Talos: architecture reconciliation and production release plan

Reviewed December 4, 2026 against the recovered RAG Architecture Diagram conversation, the original Admin Console implementation brief, current implementation, regression suites and Talos CB metadata. Historical percentage estimates are not release evidence. This is a drone-only project; parts compatibility is excluded.

## What the original plan requires versus the build

| Planned capability | Verified implementation | Remaining gap / acceptance |
|---|---|---|
| Unified interactive assistant | Vercel widget, structured reply contract, calculator, comparisons, checklists, forms, citations and theme controls | Real-store mobile/accessibility acceptance; demos do not certify live flows |
| Staff management | MFA, roles, staff queues, manual management, publication, live controls, activity, budgets and audit | First real admin activation and signed-in end-to-end acceptance |
| Public support knowledge | Reviewed procedures with model/firmware/warning matching and public citations; drafts do not leak | Initial published coverage, technician review and measured matching/abstention quality |
| Private RAG | Owner-only keyword/vector retrieval, local embeddings, extraction review and inventory | Representative corpus evaluation and import/sync acceptance; private evidence must remain separate |
| Capable conversational AI | Bounded approved-fact selection adapter; deterministic routing, sales intake and diagnostic state | Full grounded-answer generation, robust multi-turn intent reasoning and answer evaluation are still engineering work, not just API configuration |
| Drone intelligence | Approved-aircraft RPC, staff review, tank comparison, basic sales filters | Only eight aircraft specification rows were found. Research and source-backed profiles for all 13 drones; enterprise-specific suitability and comparison, package/pricing freshness |
| ROI parity | Deterministic calculator, recorded-example regressions and save-to-chat | Talos approval of inferred adjustment, performance assumptions and financing destinations |
| Memory | Server-side session state; recent turns restored with tab-scoped session key | Verified account linking and cross-device continuity are absent; define whether required for v1 |
| Costs | Shared quotas, atomic reservations, calculated spend, caps and live controls | Real-provider usage verification, invoice reconciliation, alerts and hosting-load measurement |
| Shopify | Standalone widget and embed snippet | Install in real theme, CSP/mobile acceptance; verified customer/order adapter and ownership checks |
| Zoho | Consent-aware queue, delivery worker, duplicate controls | Credentials, field mappings, OAuth refresh, worker scheduling and tested reconciliation |
| Internet search | Unavailable | Explicit scope decision, approved-source policy, citations and separate budget before adding |
| Production operations | CI, unit/SQL/browser fixtures, deployment preflight and audit records | Separate staging, release gating, retention, attachment scanning, monitoring, restore drill and incident owner |

## Current blockers verified live

- Active staff: 0.
- Approved aircraft: 0.
- Published public procedures: 0.
- Aircraft specification rows: 8, which is not a complete 13-drone knowledge base.
- Model enabled: false. No paid calls were made.

These counts are a point-in-time check, not a permanent status feed. Management launch readiness reads current counts after sign-in.

## Production hardening completed in this pass

1. Sprayer comparisons and shortlists require a verified positive numeric spray tank capacity. Enterprise or unknown-capacity records cannot silently be recommended for spraying.
2. On the provisioned product schema, changes to specifications, source URLs or product source/handle/category revoke aircraft approval and log the reason. Unchanged values do not revoke; parts approvals are unaffected. Staff must re-review changed aircraft before customer use. No aircraft content was modified or approved during deployment.
3. Management routes receive same-origin framing restrictions and no-store headers. The chatbot allows framing by its own origin, Talos domains and Shopify store subdomains. Other storefront domains require a deliberate allowlist update. Existing meta CSP continues to restrict resources. Configuration follows the Vercel headers reference: https://vercel.com/docs/project-configuration/vercel-json#headers.
4. Browser CI now exercises the actual new-turn pause admission function instead of bypassing it through the older core RPC. Preflight checks include Management response protections.

Product triggers are installed only when the separately provisioned `talos_products` schema exists. Fresh installations must provision that schema before this migration, or install the documented trigger definitions after product provisioning. The current Talos CB schema was present and inspected.

## Recommended sprint: prove an internal beta

| Order | Work | Owner / dependency | Exit evidence |
|---|---|---|---|
| 1 | Activate administrator and verify roles | Corpus owner performs sign-in/MFA | Admin sees queue #2, updates it and sees audit; unauthorized roles cannot |
| 2 | Validate manuals | Corpus owner session | Upload/review/sync a harmless document, retrieve known source/page; existing corpus preserved |
| 3 | Complete first two sprayer profiles | Talos reviewer + sourced product data | Verified specs, comparison and limitations; approve; source changes revoke approval |
| 4 | Publish initial procedure set | Talos technician/admin | Reviewed source pages, model/firmware matching, ambiguity and escalation tests; revocation works |
| 5 | Build approved-evidence answer layer | Engineering; provider testing waits for credentials | Provider-neutral interface, bounded public evidence, citation validation, abstention, hostile-document tests, budget accounting and replay safety |
| 6 | Evaluate answers and retrieval | Reviewed evaluation set + provider when available | Record source accuracy, unsupported claims, safety escalation and task success; agree thresholds before public release |
| 7 | Install Shopify widget and connect CRM | Authorized store/Zoho access | Mobile/storefront check; consented lead and support case reach correct staff/provider queues |

## Grounded-answer layer work package

The current `lib/talos-provider.mjs` selects a fact ID from at most three reviewed choices. It does not synthesize answers from private PDFs. The production design should:

- Retrieve only explicitly published public evidence for customer answers. Keep owner-only retrieval on its separate authorization path.
- Use a provider-neutral answer interface with bounded evidence, recent server-owned state and output limits.
- Resolve citation identifiers server-side. Reject invented identifiers and malformed responses; do not equate valid citation IDs with factual correctness.
- Preserve deterministic calculator/tool execution and safety escalation. Model output must not grant permissions, change prices, approve content, or send CRM messages.
- Reserve usage before a call, settle reported usage and retain unknown reservations. Keep the deployment paid-call gate independent of staff settings.
- Evaluate supported claims, source entailment, uncertain/absent evidence, prompt injection, multilingual behavior, ambiguous firmware and multi-turn corrections.
- Retain the current deterministic path as a fallback and release the answer mode behind a separate flag.

This work can be developed with fake providers before credentials are connected. Real answer quality, latency and billing cannot be certified with mocks.

## Production gates after beta

- Approve ROI assumptions and translated public content.
- Define v1 scope for enterprise drones, customer orders, cross-device memory and internet search. Do not silently advertise unavailable features.
- Establish isolated staging data and credentials; test migrations and rollback there. Current alpha shares Talos CB.
- Add release gating so production promotion follows passing CI, rather than treating independent successful deployment as approval.
- Define retention and deletion policy before enabling cleanup; never delete existing data based on an assumed retention period.
- Add attachment quarantine/scanning or explicitly disable attachment intake before a public rollout. Magic-byte checking is not malware scanning.
- Configure monitoring, failed-handoff alerts, budget alerts, backups, restore drill and an incident/support owner.
- Enable leaked-password protection if supported by the Supabase plan; verify account recovery and offboarding.
- Run load/concurrency tests, signed-in desktop/mobile tests, provider failure tests and real integration acceptance.

## Concrete source map

- `lib/talos-service.mjs`: request orchestration, quotas/provider path and database adapter.
- `lib/talos-provider.mjs`: current limited fact selector; main answer-layer extension point.
- `public/journeys/talos-journeys.mjs`, `talos-shortlist.mjs`: routing, support and sales behavior.
- `lib/private-retrieval.mjs`, `public/hybrid.mjs`: private evidence boundary and retrieval.
- `admin/src/console.mts`, `server.mts`: Management UI, auth and validated operations.
- `supabase/migrations/20261204235951_aircraft_review_invalidation.sql`: approval invalidation and audit.
- `vercel.json`, `tools/check-alpha.mjs`: deployed browser protections and read-only preflight.
- `test/core-browser.mjs`, `test/catalog-invalidation.sql`, `test/talos-shortlist.test.mjs`: release regression evidence.

## Release decision

Current classification: connected alpha, internal-beta acceptance blocked on staff access and reviewed content. Public production is not approved. Do not report a completion percentage; report which gates passed and which remain blocked.
