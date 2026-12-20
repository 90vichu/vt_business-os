# Putting VRENCES Business OS online

Allow about an hour. Steps 1 to 6 give you a working app. Steps 7 and 8 are optional.

## 1. Create the Supabase project

1. At supabase.com, create a project in the **Mumbai** region and save the database password.
2. In **Authentication > Sign In / Providers**, turn off **Allow new users to sign up**. Accounts are created inside the app.
3. In the same area, set the minimum password length to 12.

## 2. Fill in the settings

Copy `.env.example` to `.env.local`.

- **API keys page:** project URL, publishable key, secret key.
- **Connect button:** the *Transaction pooler* address goes in `DATABASE_URL`, the *Session pooler* address in `DIRECT_DATABASE_URL`. Put your database password into both. If it has symbols, URL-encode them.
- Run `npm install`, then `npm run keys`, and paste in the four lines it prints. Keep these the same forever: changing the VAPID keys turns reminders off on every device, and changing `TOKEN_ENCRYPTION_KEY` disconnects Google.

## 3. Create the tables and your account

```bash
npm run db:migrate
npm run admin:create -- you@vrencestechnologies.com "Your Name"
```

Try it with `npm run dev`.

## 4. Deploy

1. Push the folder to a **private** GitHub repository. `.env.local` is excluded automatically.
2. At vercel.com, import the repository.
3. Add every value from `.env.local` under **Environment Variables**, with `NEXT_PUBLIC_SITE_URL` set to your real address, for example `https://os.vrencestechnologies.com`.
4. Deploy. `vercel.json` already places it in Mumbai, next to the database.

Vercel's free Hobby plan is for personal, non-commercial use, so a company app needs the Pro plan or another Node host (`npm run build`, then `npm start`).

Changing any setting later needs a redeploy.

## 5. Password reset emails

In Supabase, **Authentication > URL Configuration**:

- Site URL: your app address
- Redirect URLs: `https://YOUR-APP-ADDRESS/auth/confirm`

Supabase's built-in email sender is limited and meant for testing. Add your own SMTP details there before relying on reset emails.

## 6. Turn on reminders

1. Open `supabase/scheduler.sql`, replace the two values, and run it in the Supabase SQL editor.
2. In the app, go to **Settings > Reminders**, press **Turn on reminders**, choose **Allow**, then **Send a test**.
3. Do this once on every phone and computer that should get reminders.

On iPhone and iPad, first open the app in Safari, tap **Share > Add to Home Screen**, and open it from there. Apple only allows push for installed web apps. On Android and desktop Chrome, use the browser's **Install app** option.

## 7. Gemini assistant (optional)

1. Create a key at aistudio.google.com.
2. **Turn on billing for that key's project.** Under Google's terms, content sent on the free tier can be used to improve Google's products and may be read by human reviewers, and Google says not to submit confidential or personal information to it. Paid use is excluded from that. This app sends contact names, notes and conversations, so don't use a free-tier key with real records.
3. Set a budget alert in Google Cloud.
4. Add `GEMINI_API_KEY` and redeploy. `GEMINI_MODEL` can be changed when Google retires a model.

## 8. Gmail, Calendar and Contacts (optional)

1. In Google Cloud Console, create a project and enable the **Gmail**, **Google Calendar** and **People** APIs.
2. Set up the OAuth consent screen. If vrencestechnologies.com is a Google Workspace domain, choose **Internal**: no Google review is needed.
3. Otherwise choose **External**, leave it in testing, and add yourselves as test users. Google then ends each connection after 7 days, so you'd reconnect weekly. Removing that limit for Gmail means passing Google's verification, because reading mail is a restricted permission.
4. Create an OAuth client of type **Web application** with the redirect address `https://YOUR-APP-ADDRESS/api/google/callback`.
5. Add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, redeploy, and connect each service in **Integrations**.

## Updating later

Run `npm run db:migrate` first if `supabase/migrations` has new files, then push. Migrations that have already run are skipped.
