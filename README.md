# Witch-Woofie

Witch-Woofie is a dark, responsive personal workspace for keeping track of tasks, events, memories, and household activities. The app uses Next.js, TypeScript, Tailwind CSS, Firebase Authentication, and Cloud Firestore.

## Features

- Dashboard with a personalized greeting, task statistics, today’s tasks, and upcoming events.
- Live `DD:HH:MM:SS` countdown for the next event, with a “Next Up” event preview.
- Task creation, completion, editing, subtasks, filters, and date/time scheduling.
- Event calendar and timeline views with locations, descriptions, and participant badges.
- Memory entries and an activities area with a monthly budget calculator.
- Email/password sign-in with invite-only account provisioning.
- Responsive mobile and desktop navigation with animated UI transitions.

## Tech stack

- Next.js 15 App Router
- React 19 and TypeScript
- Tailwind CSS with project design tokens
- Firebase Authentication and Cloud Firestore
- React Hook Form and Zod validation
- Framer Motion and Lucide React

## Getting started

### Requirements

- Node.js 18.18 or newer
- A Firebase project with Authentication and Cloud Firestore enabled

### Install and run

```bash
npm install
Copy-Item .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in a browser.

Available scripts:

```bash
npm run dev        # Start the development server
npm run build      # Create a production build
npm run start      # Serve the production build
npm run lint       # Run ESLint
npm run typecheck  # Run TypeScript without emitting files
```

## Firebase configuration

Add the following values to `.env.local`:

```env
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_FIREBASE_APP_ID=
MOVIES_DOMAIN=
```

In Firebase:

1. Register a web app and copy its configuration values into `.env.local`.
2. Enable Email/Password under Authentication → Sign-in method.
3. Create user accounts in the Firebase console; the app does not provide public sign-up.
4. Create a Cloud Firestore database and publish [`firestore.rules`](./firestore.rules).

See [`FIREBASE_SETUP.md`](./FIREBASE_SETUP.md) for the data model and setup notes.

## Routes

| Route | Purpose |
| --- | --- |
| `/` | Dashboard |
| `/sign-in` | Sign in |
| `/tasks` | Browse and manage tasks |
| `/tasks/add` | Add a task |
| `/events` | Browse events in calendar/timeline views |
| `/events/add` | Add an event |
| `/memories` | Browse memories |
| `/memories/add` | Add a memory |
| `/activities` | Activities hub |
| `/activities/budget-calculator` | Monthly budget calculator |

## Project structure

```text
src/
├── app/          Next.js routes and layouts
├── components/   Feature and reusable UI components
├── hooks/        Authenticated data and UI hooks
├── lib/          Firebase setup and pure helpers
├── services/     Firestore reads, writes, and selectors
├── styles/       Design tokens
└── types/        Domain models
```

The dashboard countdown is implemented in [`src/components/dashboard/EventCountdown.tsx`](./src/components/dashboard/EventCountdown.tsx). It selects the next upcoming events, updates from the parent’s current time, respects reduced-motion preferences, and links directly to event details.

## Data and security

Firebase Authentication manages sessions. Application data is stored in Firestore under user-scoped collections for tasks, events, and memories, with budget documents in the top-level `budgets` collection. Firestore rules are the security boundary; review them before deploying changes.

## Design notes

The interface is dark and token-driven. Reusable colors, spacing, typography, radii, and motion values live in [`src/styles/tokens.css`](./src/styles/tokens.css), with Tailwind mappings in [`tailwind.config.ts`](./tailwind.config.ts).
