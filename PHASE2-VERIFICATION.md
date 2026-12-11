# Phase 2 verification and known limits

Phase 2 is not yet approved. Automated tests use mocked Google responses; they do not prove live OAuth or Gmail access.

## Operational limits

- Unified inbox and unified Gmail search currently support **at most eight connected accounts**. This is an implementation/resource safeguard, not an intentional product limit. With more accounts, the API rejects unified requests rather than omitting accounts. Select a single account in the inbox mode selector or search scope selector. The frontend displays the reason.
- Gmail requests use bounded pages (up to 20 references per account for browsing and search). Initial and fallback synchronization fetches up to 50 recent inbox messages per account. History processing is capped at five pages and 250 changed messages. If history has expired or exceeds the bound, the application takes a fresh bounded recent window; older missed changes may remain stale in the cache. It does not purge cached messages on failure or fallback.
- An expired Gmail page token requires refreshing the inbox or using **Retry search** to restart that view. This may repeat pages; the UI deduplicates message identities. A failed account is reported and may be retried; results from other accounts remain available.
- HTML previews remove links, images and styles and render in a sandboxed iframe. Attachment metadata is shown; downloads are not supported. Local read and starred state do not modify Gmail.
- Search cursors are scoped to the query and connected-account set. Changing accounts invalidates them. Like Gmail's underlying pagination, results can shift while a mailbox changes.

## Owner-operated live verification

Use a private test instance and test messages. Do not paste credentials, OAuth tokens, authorization codes, or private email contents into reports or chat. Record only pass/fail, sanitized error codes and non-sensitive observations.

1. Configure a Google OAuth **web application**, enable the Gmail API, and register the four callback URLs documented in `.env.example` for the actual HTTPS `APP_URL`. Add test users if the Google OAuth consent screen is in Testing mode. Restricted Gmail scopes may require Google verification for broader use.
2. Set production environment variables securely: `APP_URL`, `OWNER_GOOGLE_EMAIL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, a unique 32-byte `ENCRYPTION_KEY`, a strong `SESSION_SECRET`, and a persistent `SQLITE_DB_PATH`. Never use the example keys. Ensure the process can read its runtime dependencies and the SQLite directory is writable and persistent. This task does not configure production deployment.
3. Open the application and sign in with the configured owner Google account. Check that Google shows only the expected OIDC identity and `gmail.readonly` permissions. Verify a different identity cannot sign into the app.
4. In Accounts, connect a second account through its separate Google flow. Confirm each account shows its correct identity; do not use another person's mailbox without permission.
5. Open the inbox and wait for initial synchronization. Compare a few non-sensitive sender/subject/date indicators against Gmail without sharing their contents. Test selected-account and unified modes.
6. Open an authorized test message. Check sender, subject, body, and attachment metadata; verify remote images are blocked and no attachment downloads occur. Use a safe test HTML message to check that scripts do not execute.
7. In each account and unified mode, use **Load more messages** until older test messages appear. Check ordering, identity labels and duplicates. If a page expires, refresh and restart browsing.
8. Search using a known sender, subject, address, and a phrase appearing in a test message body; load additional search pages and verify the selected-account scope.
9. Deliver a new test message, refresh, and confirm it appears. In a controlled test environment, inspect sanitized sync status and verify subsequent refreshes use the history path. If history expires, confirm bounded fallback preserves cached data; do not assume all older missed changes were repaired.
10. Star a test message and open it to mark it locally read. Refresh and sign out/in; verify those app-local choices persist. Independently confirm Gmail's star/read labels did not change. Test pagination in Starred if you have more than one page of locally starred messages.
11. Revoke authorization for one connected test account in Google's account settings. Check that the affected account reports a problem, other accounts remain usable, and reconnecting the same account restores access. Do not revoke an account that cannot be safely reauthorized.
12. Lock the app or let the inactivity timeout expire. Protected requests should be blocked until the owner completes the separate unlock flow. Logout should preserve connected accounts and encrypted credentials.

For isolated local development, run `npm run dev:server` and `npm run dev` with appropriate local environment configuration. Actual Google endpoints and redirect URIs must be reachable from the test instance; the sandbox's mocked tests do not substitute for this procedure.
