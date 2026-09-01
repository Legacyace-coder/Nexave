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

## Data

The supplied `data.json` contains the initial seed data. On first load the app uses the built-in seed data. After changes, goals persist in browser `localStorage`.

For a production/full-stack version, move goals/deposits to a database and replace the local state mutations with API calls.
