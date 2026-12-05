# Iron WorkForce

AI-assisted workforce holiday scheduling for SMEs — one mobile app, two roles.

**Employees** see their fixed weekly holiday, browse published schedules, and request holiday changes. **Managers** set up the company, departments and staffing rules, assign fixed weekly holidays, validate coverage, and publish schedules. The AI assists and explains — but the manager always makes the final decision.

## Stack

| Layer | Technology |
|---|---|
| Mobile app | React Native + Expo (TypeScript), Expo Router, React Hook Form + Zod, Zustand, TanStack Query |
| Backend | Supabase — Auth, PostgreSQL with Row-Level Security, RPCs, Edge Functions (later phases) |
| Scheduling model | Fixed Weekly Holiday: one fixed holiday day per employee per week |
| Validation | Pure TypeScript engine (`src/scheduling/validation.ts`) mirrored server-side in SQL |
| Builds | EAS Build in Expo cloud — no local Android Studio / Xcode needed |
| Dev workflow | Browser + Google Colab + GitHub (see `docs/SETUP.md`) |

## Repository layout

```
app/                  Expo Router screens
  (auth)/             login, register (invite-code / create company)
  (employee)/         my schedule, change requests, profile
  (manager)/          dashboard, scheduling, team, approvals
src/
  lib/                Supabase client, API helpers, date utils
  stores/             Zustand auth store (session + role context)
  scheduling/         validation engine (client mirror of server checks)
  components/         shared UI kit
  types/              database row types
supabase/
  migrations/         0001_init.sql — 18 tables, RLS isolation, RPCs
docs/
  SETUP.md            full setup: Supabase dashboard + Colab + EAS
```

## Quick start

1. Create a Supabase project and run `supabase/migrations/0001_init.sql` in the SQL editor.
2. Copy `.env.example` to `.env` and fill in your project URL + anon key.
3. In Colab: install Node 20, clone this repo, `npm install`, `npx expo install --fix`.
4. `eas build -p android --profile preview` → install the APK on your phone.

Full details: **[docs/SETUP.md](docs/SETUP.md)**.

## Roadmap status

- [x] Phase 2 — database schema (18 tables), RLS company isolation, invite system, scheduling/publish/approval RPCs
- [x] Phase 3 — auth flow, role-based navigation, employee + manager apps
- [ ] Phase 4 — manager permission management UI (permissions currently via Supabase table editor)
- [ ] Phase 5 — scheduling UX polish, employee availability
- [ ] Phase 6 — AI suggestion layer (Edge Function proxy, conflict explanations)
- [ ] Phase 7 — push notifications (in-app notifications already stored)
- [ ] Phase 8 — automated tests
- [ ] Phase 9 — Play Store / App Store release
