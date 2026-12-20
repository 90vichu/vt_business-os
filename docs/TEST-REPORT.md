# What was tested

The built app ran against a real PostgreSQL 16 database and was used through Chrome, at desktop size and with an iPhone 14 profile. Run it again with `npm run test:e2e`.

## Your acceptance list

| # | Check | Result |
| --- | --- | --- |
| 1 | Create a company | Passed |
| 2, 3 | Add three contacts with different designations | Passed |
| 4 | Searching the company shows all three | Passed, including with typos |
| 5 | Searching a compliance officer shows company and history | Passed |
| 6, 7 | Vendor, quotation, follow-up | Passed |
| 8 | Follow-up on dashboard and calendar | Passed |
| 9 | Reminder delivered | Passed to a simulated device and shown by Chrome. **Needs your phone.** |
| 10, 11 | Assistant answers match the database | Lookup, links and confirmation passed. **Needs your Gemini key.** |
| 12 | MCP endpoint and authentication | Passed with the official MCP client. **Gemini itself not connected.** |
| 13 | Desktop and mobile | Passed in Chrome. **Needs a real phone.** |
| 14 | Data persists after signing out and in | Passed |

Also covered: import, documents, trash, export, roles, cross-site requests, OAuth, Gmail, Calendar and Contacts logic, dark mode.

## What local stand-ins replaced

These services couldn't be reached from the build environment. The app's own code ran unchanged against small local servers in `tests/support/stand-ins.mjs`.

| Service | Confirm after deployment by |
| --- | --- |
| Supabase Auth and Storage | Signing in, uploading and opening a document, and resetting a password |
| Gemini API | Asking "Which follow-ups are overdue?" and comparing with the Overdue filter |
| Phone push services | **Settings > Send a test** on each device |
| Supabase scheduler | Adding a follow-up due in 20 minutes and waiting for the reminder |
| Google sign-in, Gmail, Calendar, Contacts | Connecting each and pressing **Sync now** |
| Gemini app, CLI or Enterprise | Following docs/MCP.md |

The stand-in for Gemini isn't a language model, so the quality of real answers hasn't been judged.
