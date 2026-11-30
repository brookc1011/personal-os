# UX spec

Screens, flows and visual design are owned by ChatGPT and the owner. The baseline is `PRODUCT_SPEC.md` §4. Approved designs will be linked or added here by the owner; Claude does not redesign approved flows.

## Implementation constraints found so far
Recorded so design can account for them.

- **Sign-in (D-004, Proposed).** The first visit shows Cloudflare Access's Google sign-in page, not an in-app screen. When the session expires, the app needs a "Sign in again" state that keeps pending changes visible as unsynced.
- **PWA install.** The install prompt depends on the manifest and icons being reachable without sign-in; handled in config, no design change.
- **Pending sync.** The design needs an unobtrusive pending-changes indicator and a retry action (spec §4 UX states).
- **Conflicts.** Same-field edits from two devices produce a conflict the user resolves: show both values and let the user pick. Needs a design.
- **Android notifications (1C).** Android 13+ asks for notification permission at runtime; exact alarms may need a trip to system settings on Android 14+. Both need permission-denied states and an explanation screen. Exact wording depends on the spike.
- **Lock-screen privacy (1C).** Notification text appears on the lock screen; design should decide what a reminder shows there.
