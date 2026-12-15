# Orbit database releases

Put new migrations in `supabase/migrations/` with a unique UTC timestamp. The
Orbit release workflow checks and builds the app, applies pending migrations
with the Supabase CLI, then uploads the same commit to Cloudflare Pages.
Database failures prevent publication. PR jobs run without production secrets.

## One-time cutover

1. Confirm production has the existing TimeLine schema and MCP v3 authorization
   function. The SQL outside this directory predates the automated release
   ledger. It serves as a historical reference for this project. For a new
   database, provision the legacy baseline before running this workflow.
2. Run `supabase migration list --db-url "$DATABASE_URL"` and inspect production
   for the editing RPC and permission columns. If the editing migration was
   applied manually, compare its actual definitions with the version in Git
   before recording it with `supabase migration repair 20261215070000 --status
   applied --db-url "$DATABASE_URL"`. If it has never run, let the workflow
   apply it. Investigate partial application before either action.
3. Create the GitHub environment `orbit-production`, restrict deploys to
   `orbit-foundation`, and configure review or branch protection for changes
   reaching that branch. Scope the Cloudflare token to Pages for this account.
   Set environment secrets `ORBIT_SUPABASE_DB_URL` (Supabase session pooler
   connection URI with an SSL requirement) and `ORBIT_CLOUDFLARE_API_TOKEN`.
   Set environment variables `ORBIT_SUPABASE_URL`,
   `ORBIT_SUPABASE_PUBLISHABLE_KEY` and `ORBIT_CLOUDFLARE_ACCOUNT_ID`.
   Existing Pages runtime configuration remains on the Pages project.
4. In the existing `timeline` Pages project, exclude `orbit-foundation` from
   Git-triggered preview deployments so the branch alias is published only by
   this workflow. Preserve deployment controls for other branches.
5. Set repository variable `ORBIT_RELEASE_ENABLED` to `true`, then merge the
   release PR into `orbit-foundation`. Verify the migration step, Pages deploy
   and MCP tool discovery. Existing clients must opt in to expanded MCP permissions.

For a failed code upload, retry the same release. The migration ledger skips
already recorded migrations. To fix a schema problem, use a reviewed forward
migration. Temporarily clear `ORBIT_RELEASE_ENABLED` to pause releases.
