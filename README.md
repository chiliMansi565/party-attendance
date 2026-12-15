# Year-End Party Attendance

QR check-in for the year-end party, with a welcome on the big screen.

**Stack:** Vite + React + TypeScript + Tailwind CSS · Supabase (PostgreSQL, Auth, Row Level Security) · GitHub Pages
(same as PT Scheduler)

## Pages

| URL | Who | What |
| --- | --- | --- |
| `#/` | Guests (no login) | The QR code opens this. Name + department → checked in. |
| `#/live` | Admin | Big screen. Welcomes each guest by name and department, with a counter and a "just arrived" ticker. Shows the QR code while idle. |
| `#/admin` | Admin | Upload the guest list, see who's here, check people in by hand, add walk-ins, export CSV. |
| `#/qr` | Admin | Printable QR poster for the entrance and tables. |

### How guest matching works
- Case, accents, punctuation, extra spaces and word order don't matter:
  "dela cruz, juan" matches "Juan Dela Cruz", and "Pena" matches "Peña".
- Typo → the form offers up to 3 similar names from that department ("Did you mean…").
- Right name, wrong department → "We found you in Finance. Is that you?"
- Already checked in → shows the time instead of checking in again.
- Not on the list → they're sent to the registration desk (add them as a walk-in on the admin page).
- Guests can never see the guest list. The only thing they can do is check in.

## Set up (once)

### 1. Supabase
1. Create a project (or reuse one) at supabase.com.
2. **SQL Editor** → paste and run `supabase/01_schema.sql`.
3. **Authentication → Users → Add user** → create the admin account (email + password, tick "Auto confirm").
4. **SQL Editor** → run this with that email, so the account becomes an admin:
   ```sql
   insert into private.admins (user_id)
   select id from auth.users where email = 'admin@yourcompany.com'
   on conflict do nothing;
   ```
   More admins (e.g. the person running the big screen laptop): repeat steps 3–4.
5. Recommended: **Authentication → Sign In / Providers** → turn off "Allow new users to sign up".
   (Even with sign-ups on, a new account can't see anything unless it's in `private.admins`.)

### 2. Run locally
Requires Node.js 22 (see `.nvmrc`).
```bash
npm install
cp .env.example .env.local   # fill in your Supabase URL + publishable key
npm run dev                  # http://localhost:5173
```

### 3. Deploy (GitHub Pages)
1. Push this folder to a new GitHub repository.
2. Repository → **Settings → Secrets and variables → Actions → Variables** → add
   `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
3. Repository → **Settings → Pages** → Source: **GitHub Actions**.
4. Push to `main`. The site appears at `https://<your-user>.github.io/<repo-name>/`.

The QR code always points at the site it's opened from, so print the poster from the **deployed** site,
not from localhost.

## Customize
`src/config.ts`: event name, tagline, and how many seconds each welcome stays on screen.

## Guest list format
Two columns, **Name** and **Department**, with or without a header row. Paste straight from
Excel / Google Sheets, or upload a CSV. "First Name" + "Last Name" columns also work, and "Dela Cruz, Juan" is
turned into "Juan Dela Cruz". Uploading again adds new names and skips ones already on the list;
tick **Replace the whole list** to start over (this also clears check-ins).

## On the night
1. On the laptop connected to the big screen: sign in, open `#/live`, click **Full screen**.
   It checks for new arrivals every 2 seconds. If several people arrive together they are shown one after another.
2. Put the QR poster at the entrance (the idle big screen shows the QR code too).
3. Keep `#/admin` open on a phone or laptop at the registration desk for walk-ins and people who can't find their name.
4. After a test run, use **Tools → Clear all check-ins** so the real count starts from zero.
5. Afterwards: **Export attendance (CSV)**.

## Project layout
```
.github/workflows/deploy.yml   build + publish to GitHub Pages on push to main
supabase/01_schema.sql         tables, matching, admin functions, security
src/config.ts                  event name / tagline / welcome duration
src/pages/CheckInPage.tsx      guest form (QR target)
src/pages/LivePage.tsx         big screen
src/pages/AdminPage.tsx        admin dashboard
src/pages/QrPage.tsx           printable QR poster
src/lib/api.ts                 all database calls
src/lib/csv.ts                 CSV / paste parsing
```
