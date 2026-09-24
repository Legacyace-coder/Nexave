# SaveWise — Savings Tracker

A responsive savings tracker built with React + Vite.

## Features

- Create, edit and delete goals
- Optional goal deadlines
- Add deposits with notes
- Full deposit history
- Dashboard summary statistics
- Monthly deposit chart
- Goal filtering and sorting
- Detailed goal pages
- Completed goal state
- Empty states
- Responsive mobile/tablet/desktop UI
- Keyboard-friendly controls and visible focus states
- Form validation
- Local persistence with `localStorage`
- Starter data in `data.json`

## Run

```bash
npm install
npm run dev
```

Then open the local Vite URL.

### Supabase configuration

The app can run in local-only mode without Supabase. Remote authentication,
cloud goals, recurring plans, transactions, and saved suitability profiles
require a `.env.local` file based on `.env.example`:

```bash
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
```

Restart the Vite dev server after adding or changing these variables. Do not
commit `.env.local` or real credentials.

In Supabase Authentication settings, add your local and production app URLs to
the allowed redirect URLs. For local development, add:

```text
http://localhost:5173
http://127.0.0.1:5173
```

To enable Gmail login, configure Google under Authentication → Providers and
add the Supabase callback URL shown in that provider's setup instructions to
your Google OAuth client's authorized redirect URIs. Nexave sends users back
to the current app origin after Google login and password recovery.

## Data

The supplied `data.json` contains the initial seed data. On first load the app uses the built-in seed data. After changes, goals persist in browser `localStorage`.

For a production/full-stack version, move goals/deposits to a database and replace the local state mutations with API calls.
