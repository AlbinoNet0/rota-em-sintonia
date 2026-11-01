# Development roadmap

- [ ] Correct mobile Auth provisioning/reset with administrator/MFA authorization and conflict-safe linking.
- [ ] Persist collaborator registrations/status in Cloud and expose the explicit mobile access action.
- [ ] Apply active-collaborator access migration and verify security and functioning.

- [ ] Remove source comments from app-owned editable code, preserving generated files.
- [ ] Android APK request — native APK packaging is outside the supported web environment; offer Android home-screen installation.

- [ ] Add validated username profiles, email verification and secure password recovery.
- [ ] Protect administration with explicit roles and server-side checks; add role management.
- [ ] Offer optional TOTP MFA and session revocation.
- [ ] Harden saved-data validation and safe errors; verify security flows and regression tests.
- [ ] Authorize the initial administrator — requires the user's designated account.

- [x] Connect Cloud login without additional profiles.
- [x] Add private Cloud save/load for prototype data with conflict protection.
- [ ] Verify signed-in save/load and logout end-to-end — waiting for the first Cloud account; public views, schema validation and owner policies verified.

- [x] Polish filtered reports for printing and saving as PDF.
- [x] Polish existing registration masks and validation without adding personal-document storage.
- [x] Add opt-in simulated automatic change expiration and verify safeguards.
- [x] Verify polished flows and existing regression tests.

- [x] Continue development by resolving preview failures and verifying the integrated demonstration.
- [x] Finish route creation, ordered points and assignments.
- [x] Finish route monitoring and mobile-confirmed change requests.
- [x] Finish operational demonstration access, execution, passage markers, incidents and simulated location.
- [x] Finish offline and synchronization states, with central-confirmed finalization.
- [x] Finish execution reports and filters.
- [x] Verify business safeguards, navigation and desktop/mobile flows.