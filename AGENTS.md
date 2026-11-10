<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Current architecture
- Dashboard entries and route counters aggregate by route group (legacy schedules use their source route); execution rows remain available in operational details and reports.
- Visible identifiers come from persisted four-digit RT/SR codes and bounded execution numbers, never technical occurrence codes; database allocators serialize allocation and fail explicitly on exhaustion.
- The administrative product is a desktop-oriented web application built with TanStack Start, React and TypeScript. Operational collaborators, vehicles, routes, route points, events and changes are authoritative in shared Supabase tables.
- Admin pages use administrator-protected server functions and the existing database RPCs for atomic route/point saves and assignments. Preserve admin/MFA checks, RLS, optimistic route versions and the existing Android RPC payload.
- Never use StoreProvider seed data or localStorage as the source of truth for administrative routes, assignments, vehicles, dashboard, reports or collaborator history. The collaborator admin must read/write Supabase and must not mirror records into StoreProvider.
- The browser route `/mobile` remains an explicitly demonstrative experience. Keep its simulated offline/network controls separate from the native Android app; do not claim a browser simulation verifies APK synchronization.
- The Android application is Kotlin/Jetpack Compose with Room and WorkManager. It uses `mobile_pull`, `mobile_push_events` and `mobile_respond_change`; preserve offline definitions, idempotent event IDs and server confirmation semantics.
- Route point edits create a new route version. Keep historical point versions and immutable route events; do not delete/rewrite operational history. Add schema changes only as new, additive migrations.
- The dashboard and execution reports derive confirmed starts, markers, incidents and finalization from rows accepted into `route_events` and the corresponding route status. Use Realtime invalidation with a polling fallback.
- Keep `/admin` inside the server-verified administrator subtree. Server functions validate with Zod and use `requireAdministrator`; never expose the service role or store account passwords/TOTP secrets in the client.
- Private prototype snapshots remain separate from operational data and use owner-scoped RLS and revision compare-and-swap. They are not a backup or source of truth for routes.
- Use deterministic simulation only for `/mobile` browser demonstration and its tests. Operational routes and event acknowledgments must come from Supabase.
- Preserve route IDs and collaborator text IDs already present in the database. Collaborator deactivation must continue to revoke mobile operational access through the database helper.
- Avoid rewriting published Git history: no force push, rebase, amend or squash. Commits on the connected branch sync back to Lovable.
