# VRENCES Business OS

Internal CRM, follow-up and business intelligence app for VRENCES Technologies.

Next.js 16, TypeScript, Tailwind CSS, Supabase (PostgreSQL, Auth, Storage), Google Gemini, MCP, Web Push.

- **Put it online:** [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)
- **Connect Gemini and other AI apps:** [docs/MCP.md](docs/MCP.md)
- **Security, backups and recovery:** [docs/SECURITY.md](docs/SECURITY.md)
- **What was tested, and what still needs a live check:** [docs/TEST-REPORT.md](docs/TEST-REPORT.md)

## Run it on your computer

Needs Node 22 or later and a Supabase project (steps 1 to 3 of the deployment guide).

```bash
npm install
cp .env.example .env.local      # fill it in; "npm run keys" prints four of the values
npm run db:migrate
npm run admin:create -- you@vrencestechnologies.com "Your Name"
npm run dev                     # http://localhost:3000
```

## Where things are

| Path | What it holds |
| --- | --- |
| `supabase/migrations` | Tables, security rules, search, triggers |
| `supabase/scheduler.sql` | The five-minute reminder schedule |
| `src/lib/entities.ts` | Every record type and field. Forms, lists, import and AI tools read from it |
| `src/lib/records.ts`, `search.ts`, `dashboard.ts` | Reading and writing records |
| `src/lib/reminders.ts`, `notify.ts` | Which reminders are due, and sending them |
| `src/lib/ai` | Gemini assistant, its tools, and confirmed changes |
| `src/app/api/mcp`, `src/app/api/oauth` | MCP server and its sign-in |
| `src/lib/google` | Gmail, Calendar and Contacts |

**To add a field:** add the column in a new file in `supabase/migrations`, then add one line in `entities.ts`. If the table's view uses `select x.*`, recreate that view in the same migration so it picks up the column.

## Tests

```bash
npm run test:unit    # reminders and validation
npm run test:db      # security rules and search, needs a local PostgreSQL 15+
npm run test:e2e     # the whole app in Chrome, needs local PostgreSQL and Chrome
```

`TEST_ADMIN_DATABASE_URL` points the last two at your local server. They create and drop databases named `vbo_db_test` and `vbo_e2e`. Never point them at Supabase.
