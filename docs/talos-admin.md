# Talos AI Admin Console

The console lives at `/admin/`. Open `/admin/?demo=1` for a read-only workspace with fictional records. The keyword playground uses the same fictional corpus in every environment and makes zero inference calls.

## Architecture and inspected baseline

The branch is based on `feature/model-ready-chat` (`73b22e3`), which includes the private retrieval development branch (`4d5f54c`) and the mock chat/calculator. Production's `main` was at `3ff11cd` at inspection. The repository documents a static Vercel deployment sourced from `public/`; the development branches also have Node handlers under the repository-root `api/`. Live Vercel settings were unavailable for inspection. The live Supabase catalog showed two RLS-protected tables, `agras_documents` (155 rows) and `agras_passages` (1,142 rows). Their keys are scoped to the owner. Existing retrieval code, RLS, corpus migrations, and public chat page are untouched.

Staff use email/password and an enrolled TOTP factor. In-memory access tokens expire in the UI after at most 15 minutes; there is no automatic refresh or browser storage. Supabase verifies the bearer before the API checks the signed MFA claim. Each SQL operation then checks an active staff membership, role, and queue membership. Staff privileges convey no access to the private corpus.

The API uses a server-only credential for two narrowly scoped RPCs. Operational tables live in a separate schema with row-level security and no staff, anon, or service-role grants to the schema. The RPC implementation runs under the migration owner, with fixed search paths and execution granted only to the service role. Keep the credential in Vercel server environment variables. Protect previews with Vercel access controls and use only redacted records. The console does not ingest transcripts, credentials, original files, proprietary passages, or private evidence traces automatically.

| Area | Functional MVP | Integration status |
|---|---|---|
| Overview and analytics | Role-scoped counts by module and status | Model metrics, service health, business outcomes and labor savings telemetry unavailable |
| Conversations | Redacted review entries, queue scoping, search of loaded entries, assignment, flagging and escalation | Live capture and transcript, feedback and execution-trace feeds unavailable |
| Knowledge and OCR | Classified review queue, reference and revision tracking, approve/request changes/archive; approval of public candidates limited to administrators | Private file uploads, PDF/CSV ingestion, page preview and OCR/index jobs unavailable |
| Models and tools | Versioned model/prompt drafts, history and rollback; per-tool policy records | Provider routing, publish workflow and runtime tool enforcement unavailable |
| Costs | Monthly plan, forecast, capacity and projected 50/80/100% thresholds | Usage ledger, actual billing, enforced quotas and spend alerts unavailable |
| Evaluation/playground | Saved test cases and deterministic keyword comparison on fictional citations | Persisted runs, semantic/hybrid retrieval and model evaluation unavailable |
| CRM | Role-scoped core handoffs, contact summaries, attachment access, status updates and manual review records | Optional Zoho dispatch worker. Shopify integration unavailable |
| Security/settings | Staff roles, access deactivation, recent audit activity and operational settings | Staff invitation, MFA provisioning, external security-event feed, retention automation and advanced redaction unavailable |
| Notifications | In-app queue notifications for flagged, escalated and qualified records, manual alerts and acknowledgement | External delivery and telemetry-driven alerts unavailable |
| Emergency | Audited, fail-closed pause/resume gate for new mock chat requests on enabled previews | No production assistant/provider is attached to the gate; already-started requests can finish |

An admin can read all operational queues. Technicians see support, sales staff see sales, and engineers see engineering. Queue ownership is fixed after creation. Only administrators can write policy, cost and settings records or manage other staff memberships. Engineers can edit evaluation cases and read model/tool drafts. Notifications routed across queues contain an opaque record ID and generic title. Review decisions never write to or publish from the private index.

## Verify locally

Use Node 24 for generation. Generated .mjs files are checked in so the static assets deploy without a build step.

```sh
node admin/build.mjs
node --test test/*.test.mjs tools/*.test.mjs
python3 -m http.server 8000 --directory public
```

Use `http://localhost:8000/admin/?demo=1` for static review. Apply the new migration and run `test/talos-admin-db.sql` only against a disposable Supabase database. The SQL test rolls back its fixtures. Existing production and owner-only retrieval do not require this migration.

## Authorized staging setup

1. Use a protected Vercel preview with repository-root Functions resolution and `public` for static output. With the Other framework preset, Vercel recognizes `public` as static output. Verify that POST `/api/talos-admin` reaches the handler. [Vercel build settings](https://vercel.com/docs/builds/configure-a-build)
2. Set the preview-only variables from `.env.example` using an isolated Supabase project. Use its modern publishable key for the browser, and its service-role credential only on the server. Apply just the additive Talos migration in staging. The API rejects production mode. To use Talos CB on a protected Vercel preview, configure its project URL and keys in the Preview environment and set `TALOS_ALLOW_CB_ADMIN_PREVIEW=true` there. Keep the service credential server-side. Use an existing user with verified MFA and an active staff profile. The private document index also requires the corpus owner session.
3. Provision a confirmed password-based user with a verified TOTP factor through a trusted Supabase Auth client. The console supports challenge and verification. Use the staging SQL editor to bootstrap the first admin by UUID, then use Security for subsequent memberships. [Supabase authenticator setup](https://supabase.com/docs/guides/auth/auth-mfa/totp)

   ```sql
   insert into talos_ops.staff_profiles (user_id, role)
   values ('<existing-staging-user-uuid>', 'admin');
   ```

4. Enable `ENABLE_TALOS_ADMIN` for the protected preview, then sign in and verify the staff role, queue visibility, approval and audit behavior. Mock chat starts paused when the console gate is enabled, including when the operational database cannot be reached. If mock chat testing is wanted, explicitly enable its separate flag and resume it from Emergency control. Confirm POST `/api/chat-preview` returns 503 while paused.
5. Revoke access in Security when an employee leaves. Access is removed on the next request because membership is checked in the database. Also revoke Supabase sessions and remove the account through the staging Auth workflow.

No hosted provider credentials are required. Before integrating inference, implement runtime policy checks, atomic spend reservations, provider usage reconciliation and emergency-gate enforcement in the actual provider path.

## Customer handoffs and Zoho delivery

Apply the admin, core, and staff handoff migrations in timestamp order on the same staging database. Both APIs must point at this database. Set the core and admin server credential variables separately as described in their guides. Customer submissions remain in the core handoff table. Staff with verified MFA open CRM to see the queues their active membership allows. Sales sees leads, technicians see support, and administrators see both. The dashboard demo continues to use fictional examples. Overview counts for staff-created CRM records are separate from the customer queue inside CRM.

The staff view shows the submitted email, aircraft and issue, sales requirements, reported checks, and diagnostic outcomes. A staff attachment download requires a separate authorized, audited request. The optional Zoho checkbox covers email and summary. Existing handoffs and submissions without this opt-in stay internal. The Zoho payload excludes attachments, transcripts, internal evidence IDs and credentials.

The explicit operator command `node tools/deliver-zoho.mjs` handles one opted-in job. It requires `TALOS_ZOHO_DELIVERY_ENABLED=true`, the staging Supabase URL and service-role key, a valid server-side `TALOS_ZOHO_ACCESS_TOKEN` for the intended US CRM and Desk organizations, `TALOS_ZOHO_DESK_ORG_ID`, `TALOS_ZOHO_DESK_DEPARTMENT_ID`, and `TALOS_ZOHO_LEAD_REFERENCE_FIELD` naming a unique custom CRM lead field for the Talos UUID. Use a test Desk organization and `TALOS_ZOHO_CRM_SANDBOX=true` for sandbox CRM. The worker does not refresh OAuth, schedule itself, or provision provider fields. Configure the account layout to accept email-only customer identification. CRM and Desk use the submitted email as the contact display name until staff receive a name.

A database claim reserves each handoff for one worker. A confirmed provider ID marks it delivered. A rejected or ambiguous result becomes `needs_review`. Interrupted claims remain `sending`. For either state an operator must search Zoho by the UUID (lead custom field or ticket subject) before manually reconciling the outbox. Record a confirmed remote ID as delivered, or restore pending only after confirming the provider did not create the record. With access to the staging database, select the UUID from `talos_ops.zoho_outbox` by the handoff ID. Normal retries never select sending or needs-review rows. No worker is scheduled or enabled by the migration.

[Zoho CRM upserts](https://www.zoho.com/crm/developer/docs/api/v8/upsert-records.html) · [Zoho Desk API](https://desk.zoho.com/DeskAPIDocument)


## Publishing reviewed customer support instructions

On staging, apply the playbook migration after the staff handoff migration. In the authenticated console open Knowledge & OCR → Publish a playbook. Enter the exact aircraft, firmware (or `all` when reviewed for every firmware), warning, public citation title and URL, and one to twelve customer-facing steps. Enter up to sixteen reviewed alternate warnings or exact error codes, one per line. Enter first and last source page for each step. Confirm the public wording and source before publishing. Technicians can inspect publications and revision history. An active administrator with an MFA-verified session can publish, revise or revoke. Staff review notes, source PDFs, and owner-only text do not feed this workflow.

A new successful chat turn reads up to 50 enabled publications from the same database. Each published revision has its own runtime ID so earlier step outcomes do not apply to revised instructions. Revocation affects subsequent new turns. Completed request retries and conversation history preserve what the customer previously received. Configured legacy playbooks remain available. Duplicate warning/model/overlapping firmware combinations among managed publications are rejected. If multiple eligible instructions match at runtime, including a legacy entry or a paraphrased warning, the assistant routes to a technician. Disabling playbook lookup suppresses both sources. Changes between two administrators require reloading the latest revision before another save.
