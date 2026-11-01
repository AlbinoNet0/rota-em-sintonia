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

## Prototype architecture
- Keep shared demonstration data in StoreProvider with pure operational guards in operation-rules; the prototype must not imply a real central backend.
- Cache assigned route definitions on demonstrative login or explicit refresh; event synchronization updates cached execution status only, and active-route point changes require mobile confirmation, to preserve loaded offline definitions.
- Use separate administrative leaf routes and a mobile operational screen with task tabs so both experiences keep their own navigation.
- Use deterministic configurable simulated confirmation failures rather than random results so synchronization can be demonstrated and tested reliably.
- Reuse a failed finalization event on retry so confirmed completion does not leave a duplicate pending finalization.
- Keep registration normalization and validation in browser-safe pure helpers so equivalent plate formats cannot evade duplicate checks.
- Print execution reports from the filtered on-screen dataset using print CSS and the browser PDF destination, avoiding a second report data source.
- Simulated change expiration is opt-in per request, starts at device receipt with a persisted deadline, and never mutates route definitions, cached points or execution events; enforce the deadline in store responses as well as timers.
- Cloud username profiles are separate from protected role rows; signup never grants administration, server middleware revalidates users and MFA, and role changes use an authorized database function with audit events to prevent privilege escalation.
- Private prototype snapshots use owner-scoped RLS and authenticated server functions with revision compare-and-swap, while operational state remains demonstrative and save/load is explicit.
- Administrative routes live inside the managed authenticated subtree with a server-verified role gate; account security remains accessible for second-factor challenges. Account passwords and TOTP secrets are handled by Cloud Auth, never by the demonstration store.
- Keep one root Cloud auth subscriber and the managed client-only authenticated gate; private workspace routes live under that gate and logout clears private query cache and loaded local data.
- Collaborator administration reads and writes Cloud via administrator-protected server functions and mirrors confirmed registrations into the demo store; preserve text IDs and leave demonstration route execution unchanged.
- Mobile account provisioning dynamically loads the privileged Auth client only after administrator/MFA authorization, uses pure canonical identity rules, and links with the authenticated conflict-safe RPC before resetting an existing account password; inactive collaborators lose operational access through the database helper.
