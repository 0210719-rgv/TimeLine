# TimeLine 2.0 — Foundation v0.2

## Dynamic prototype (December 3, 2026)

`002_dynamic_documents.sql` extends the foundation with lossless workspace documents, version checks, soft archiving and revision history. The `web/` prototype is separate from the legacy timeline and reads only Supabase, never repository JSON. Users require explicit workspace membership. The normalized project/work-item model remains a foundation for a later reconciled mapping; documents are the transitional source of truth.

Run `node --test v2/tests/*.test.mjs` from the repository root. Build for Cloudflare Pages with `node v2/build.mjs`, setting `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in the build environment. Output directory: `v2/dist`. Never expose a database password, secret/service-role key, or source JSON through the web build.

After provisioning an explicitly authorized workspace, generate the additive, transactional import with `node v2/src/import-sql.mjs data <workspace-uuid> <new-private-file.sql>`. Execute it in the project's admin SQL editor only. It aborts on changed existing data or mismatched counts, and preserves nested and auxiliary records. The generated SQL contains personal data and must not be committed or published. No data migration has been performed yet.

Production gates still include actual account provisioning and secure sign-in, verified end-to-end migration, proper timeline UI integration, dependency validation on changes, secure backups, and hosting. Do not treat the prototype as a finished replacement for the existing timeline.

Isolated development package. No personal data, credentials, production database or hosting configuration is included. This is not a deployed application. Node.js 22+; no npm dependencies.

## Run

```sh
node --test tests/*.test.mjs
node src/import-plan.mjs /path/to/TimeLine/data
```

The dry run prints an inventory and validation results without printing record titles or content or changing the source. To generate a sensitive intermediate migration plan, explicitly add `--private-output /secure/path/plan.json`. The destination must not exist; keep it outside public repositories, shared directories and cloud build artifacts. POSIX permissions are requested as 0600; verify local access controls. The intermediate plan is not a database import script and includes original metadata and auxiliary records. It must not be uploaded publicly.

## What's implemented
- Source inventory, stable identifiers, nested goal/milestone/task hierarchy, dependency validation, cycle detection, mapping of observed legacy statuses and priorities, date validation, preservation of auxiliary records and unknown item metadata, source fingerprints, explicit local export only. Unknown owner mappings produce warnings; unresolved dependencies and unmapped statuses produce errors.
- A deterministic briefing engine: overdue and upcoming deadlines, blocked tasks, unresolved prerequisites, awaiting responses and actionable tasks. An unresolved, missing or cancelled prerequisite never unblocks a dependent task. The date is supplied by the caller in the workspace timezone. The input must already be authorized and validated by the backend. The engine is not an AI scheduler and does not send notifications or perform external actions.
- An updated draft PostgreSQL/Supabase schema that explicitly grants authenticated clients read-only access. Direct writes from browsers are not enabled. Existing composite foreign keys and workspace-scoped RLS are retained. SQL is unexecuted and requires verification in a fresh development database.

## Decisions and limits
- Map legacy goals to canonical projects only after reviewing their meaning; do not assume one legacy goal equals one of the new projects. Keep legacy IDs, maintain a crosswalk and map identities to authenticated user UUIDs explicitly. Preserve all original JSON and Git history.
- The intermediate plan preserves metadata, but the current SQL tables cannot yet store every legacy field or auxiliary record. Additional schemas, policies and reconciliation tooling are required. No records have been imported.
- Next migration must introduce server-side transactional write operations, cycle prevention, revision checks, audit events, idempotent imports and a safe membership-provisioning process. Test simultaneous edits and tenant isolation. Do not expose service-role keys to clients. Add private storage and backup/restore tests before production.
- No live data or physical devices were used for unit tests. No SQL or RLS runtime tests have been executed.

## Cutover gates
1. Unpublish old public TimeLine Pages and make repository private. Preserve history securely; review previous public exposure separately.
2. Connect a fresh Supabase development environment, configure email authentication and verify owner/editor/viewer and cross-workspace access rules, including anonymous access denial.
3. Run import planner against a private checkout and reconcile all record counts, legacy IDs, user mappings and dependencies. Add auxiliary schemas and import transaction; validate on synthetic fixtures before real data.
4. Add safe write API, audit trail and restore testing. Then add Project Control Center, integrate existing timeline and Field, and deploy authenticated previews.

No existing repository files were changed by this package.

## Orbit MCP task status updates

For an existing Orbit deployment, apply `v2/migrations/assistant_update_task_status.sql` **after** the earlier assistant migrations and **before** deploying the updated Pages app. This migration adds a separate, default-off status permission; it does not change existing grants or tasks. Back up the database and verify the migration in staging first.

Refresh the connector's tool list after deployment. Reauthorize the connector and enable **Allow [assistant] to update task status** for the selected workspace. Existing connections can still read and, if already authorized, add tasks. For **Done**, first call `list_timeline` for the goal revision, then use `update_timeline_task_status` with that goal and task ID, `status: "completed"`, and the revision. The tool updates exactly one task (including milestone tasks), not the goal or milestone. Re-read on conflicts.

## Orbit MCP goal and milestone creation

Apply `v2/migrations/assistant_create_timeline_structure.sql` after the assistant goal/status migrations and before deploying updated Pages functions or consent UI. Validate in staging. Existing authorizations keep their grants; creation is independently opt-in at **Allow [assistant] to create goals and milestones**. Refresh the connector's available tools after deployment and reauthorize to grant creation.

- `create_timeline_goal`: create a planned top-level goal (a project in the TimeLine data model), providing a stable goal ID, title and domain.
- `create_timeline_milestone`: add a planned milestone to an open goal, providing its current revision and a stable milestone ID. Re-read the parent goal after a revision conflict.
- Both creation tools accept optional summary, start date, and target date. Retries reuse the same ID and fields. Existing records aren't overwritten. Use the existing add-task permission and tool for tasks.
