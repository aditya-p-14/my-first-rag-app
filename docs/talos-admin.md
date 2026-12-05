# Talos AI Admin Console

The console lives at `/admin/`. Open `/admin/?demo=1` for a read-only workspace with fictional records. The keyword playground uses the same fictional corpus in every environment and makes zero inference calls.

## Current alpha

The chatbot, staff console and owner-only manual index share Talos CB. The production Vercel integration supplies credentials only to the backend. Staff sign in with email/password and MFA; every privileged operation checks active membership. Private manuals still require the corpus owner and are not automatically published to customers.

| Area | Connected behavior | Remaining limitations |
|---|---|---|
| Live chatbot controls | Actual tool switches, model budget, pause/resume, settings history and restoration | Paid routing requires provider configuration and a separate paid authorization gate |
| Chat activity | Latest 100 actual questions/replies, feedback, support gaps and timings; administrators only | Longer-term reporting, redaction and retention automation pending |
| Drone catalog | Source-backed aircraft review, name editing, approval and revocation | New ingestion, source-specification editing and freshness automation pending |
| Knowledge Base | Integrated manual import/sync/retrieval; staff drafts; reviewed publication; archive/restore and publication linkage | Corpus owner session and reviewed public content required |
| Advanced model drafts | Saved proposed model/prompt settings | Arbitrary prompts, temperature and model changes are not activated by saving a draft |
| Costs | Actual calculated confirmed/reserved model spending and runtime cap | Provider invoices, hosting bills and external alerts pending |
| Evaluation | Saved cases and fictional keyword playground; owner retrieval testing | Persisted real evaluation runs and representative scoring still needed |
| CRM | Real customer handoff queue, status changes and audited attachment access | Attachment scanning, Shopify orders and configured Zoho delivery pending |
| Security | Role membership, MFA, first-owner setup and staff access deactivation | Invitations, retention and operational security monitoring pending |

Live changes require an administrator and a reason. Stale settings are rejected. Restoring settings loads an earlier snapshot into the form; an explicit Apply is still required. Pause rejects new chat requests before any turn or provider reservation is created. In-flight requests can finish. Owner retrieval and history reads remain available.

Support drafts remain private to staff. Publishing requires reviewed public source citations and page ranges. Archiving a draft does not revoke the associated customer-facing procedure; use Customer playbooks to revoke it. Staff-only notes and private PDFs never enter that publication automatically.

## Verify locally

Use Node 24 for generation. Generated .mjs files are checked in so the static assets deploy without a build step.

```sh
node admin/build.mjs
node --test test/*.test.mjs tools/*.test.mjs
python3 -m http.server 8000 --directory public
```

Use `http://localhost:8000/admin/?demo=1` for static review. Apply the new migration and run `test/talos-admin-db.sql` only against a disposable Supabase database. The SQL test rolls back its fixtures. Existing production and owner-only retrieval do not require this migration.

## Historical staging setup

For the deployed alpha, use the owner-only **Create first staff admin** sign-in flow. The following describes isolated preview setup; production alpha now uses the explicit integrated-environment guard.

1. Use a protected Vercel preview with repository-root Functions resolution and `public` for static output. With the Other framework preset, Vercel recognizes `public` as static output. Verify that POST `/api/talos-admin` reaches the handler. [Vercel build settings](https://vercel.com/docs/builds/configure-a-build)
2. Set the preview-only variables from `.env.example` using an isolated Supabase project. Use its modern publishable key for the browser, and its service-role credential only on the server. Apply just the additive Talos migration in staging. The API rejects production mode. To use Talos CB on a protected Vercel preview, configure its project URL and keys in the Preview environment and set `TALOS_ALLOW_CB_ADMIN_PREVIEW=true` there. Keep the service credential server-side. Use an existing user with verified MFA and an active staff profile. The private document index also requires the corpus owner session.
3. Provision a confirmed password-based user with a verified TOTP factor through a trusted Supabase Auth client. The console supports challenge and verification. Use the staging SQL editor to bootstrap the first admin by UUID, then use Security for subsequent memberships. [Supabase authenticator setup](https://supabase.com/docs/guides/auth/auth-mfa/totp)

   ```sql
   insert into talos_ops.staff_profiles (user_id, role)
   values ('<existing-staging-user-uuid>', 'admin');
   ```

4. Enable `ENABLE_TALOS_ADMIN` for the protected preview, then sign in and verify the staff role, queue visibility, approval and audit behavior. Mock chat starts paused when the console gate is enabled, including when the operational database cannot be reached. If mock chat testing is wanted, explicitly enable its separate flag and resume it from Emergency control. Confirm POST `/api/chat-preview` returns 503 while paused.
5. Revoke access in Security when an employee leaves. Access is removed on the next request because membership is checked in the database. Also revoke Supabase sessions and remove the account through the staging Auth workflow.

No hosted provider credentials are required for deterministic flows. Atomic reservations, runtime tool controls and the new-turn pause gate are implemented. Verify provider configuration, rates and invoice reconciliation before authorizing billable traffic.

## Customer handoffs and Zoho delivery

Apply the admin, core, and staff handoff migrations in timestamp order on the same staging database. Both APIs must point at this database. Set the core and admin server credential variables separately as described in their guides. Customer submissions remain in the core handoff table. Staff with verified MFA open CRM to see the queues their active membership allows. Sales sees leads, technicians see support, and administrators see both. The dashboard demo continues to use fictional examples. Overview counts for staff-created CRM records are separate from the customer queue inside CRM.

The staff view shows the submitted email, aircraft and issue, sales requirements, reported checks, and diagnostic outcomes. A staff attachment download requires a separate authorized, audited request. The optional Zoho checkbox covers email and summary. Existing handoffs and submissions without this opt-in stay internal. The Zoho payload excludes attachments, transcripts, internal evidence IDs and credentials.

The explicit operator command `node tools/deliver-zoho.mjs` handles one opted-in job. It requires `TALOS_ZOHO_DELIVERY_ENABLED=true`, the staging Supabase URL and service-role key, a valid server-side `TALOS_ZOHO_ACCESS_TOKEN` for the intended US CRM and Desk organizations, `TALOS_ZOHO_DESK_ORG_ID`, `TALOS_ZOHO_DESK_DEPARTMENT_ID`, and `TALOS_ZOHO_LEAD_REFERENCE_FIELD` naming a unique custom CRM lead field for the Talos UUID. Use a test Desk organization and `TALOS_ZOHO_CRM_SANDBOX=true` for sandbox CRM. The worker does not refresh OAuth, schedule itself, or provision provider fields. Configure the account layout to accept email-only customer identification. CRM and Desk use the submitted email as the contact display name until staff receive a name.

A database claim reserves each handoff for one worker. A confirmed provider ID marks it delivered. A rejected or ambiguous result becomes `needs_review`. Interrupted claims remain `sending`. For either state an operator must search Zoho by the UUID (lead custom field or ticket subject) before manually reconciling the outbox. Record a confirmed remote ID as delivered, or restore pending only after confirming the provider did not create the record. With access to the staging database, select the UUID from `talos_ops.zoho_outbox` by the handoff ID. Normal retries never select sending or needs-review rows. No worker is scheduled or enabled by the migration.

[Zoho CRM upserts](https://www.zoho.com/crm/developer/docs/api/v8/upsert-records.html) · [Zoho Desk API](https://desk.zoho.com/DeskAPIDocument)


## Publishing reviewed customer support instructions

On staging, apply the playbook migration after the staff handoff migration. In the authenticated console open Knowledge & OCR → Publish a playbook. Enter the exact aircraft, firmware (or `all` when reviewed for every firmware), warning, public citation title and URL, and one to twelve customer-facing steps. Enter up to sixteen reviewed alternate warnings or exact error codes, one per line. Enter first and last source page for each step. Confirm the public wording and source before publishing. Technicians can inspect publications and revision history. An active administrator with an MFA-verified session can publish, revise or revoke. Staff review notes, source PDFs, and owner-only text do not feed this workflow.

A new successful chat turn reads up to 50 enabled publications from the same database. Each published revision has its own runtime ID so earlier step outcomes do not apply to revised instructions. Revocation affects subsequent new turns. Completed request retries and conversation history preserve what the customer previously received. Configured legacy playbooks remain available. Duplicate warning/model/overlapping firmware combinations among managed publications are rejected. If multiple eligible instructions match at runtime, including a legacy entry or a paraphrased warning, the assistant routes to a technician. Disabling playbook lookup suppresses both sources. Changes between two administrators require reloading the latest revision before another save.


### Alpha password sign-in
Connected production alpha accepts Supabase-verified email/password sessions (AAL1) for approved staff. Set `TALOS_REQUIRE_STAFF_MFA=true` to restore required MFA; other environments require MFA by default. The UI follows the server auth configuration. Membership and role checks, owner-only first-admin activation, audit logging, and 15-minute console sessions remain enforced. Existing authenticator factors are not removed. Require MFA again before production rollout.
