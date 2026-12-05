# Iron WorkForce — Setup Guide (browser + Colab, no local dev machine needed)

The only "source of truth" for code is this GitHub repo. Colab VMs are wiped regularly, so always `git pull` fresh and never leave unpushed work behind.

---

## Part 1 — Supabase backend (browser, ~15 minutes)

1. Go to [supabase.com](https://supabase.com) and create a free project (pick a region close to you).
2. When the project is ready, open **SQL Editor** in the sidebar.
3. Open [`supabase/migrations/0001_init.sql`](../supabase/migrations/0001_init.sql) here on GitHub, copy **everything**, paste it into the SQL editor and press **Run**. It creates all 18 tables, Row-Level Security policies, triggers and RPC functions. You should see `Success. No rows returned`.
4. Go to **Authentication -> Providers -> Email** and **disable "Confirm email"** (simplifies first testing; re-enable later with SMTP).
5. Go to **Settings -> API** and copy:
   - `Project URL`
   - `anon public` key (NOT the service_role key)

## Part 2 — Configure the app

1. Create a file named `.env` in the repo root (locally or in Colab later):
   ```
   EXPO_PUBLIC_SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
   ```
2. `.env` is git-ignored — never commit it.

## Part 3 — Colab workspace (one-time, ~10 minutes)

New Colab notebook, then run these cells:

**Cell 1 — install Node.js 20:**
```bash
!curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
!apt-get install -y nodejs
!node -v
```

**Cell 2 — clone and install:**
```bash
%cd /content
!git clone https://github.com/Farrukh-Munir1/Iron-WorkForce.git
%cd Iron-WorkForce
!npm install
!npx expo install --fix
```

**Cell 3 — write your `.env`** (paste your own values):
```bash
%%writefile .env
EXPO_PUBLIC_SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
```

**Cell 4 — create an Expo account** if you do not have one at [expo.dev](https://expo.dev), then:
```bash
!npm install -g eas-cli
!eas login
!eas init
```

**Cell 5 — build an APK in the cloud (no Android Studio needed):**
```bash
!eas build -p android --profile preview
```
When the build finishes you get a download link. Install the APK on your Android phone.

## Part 4 — First end-to-end test (on your phone)

1. **Register as manager:** open the app -> Register -> choose **Manager**, fill name/email/password, leave invite code empty, enter a **company name** (e.g. "Acme Trading"). You become the company admin automatically.
2. **Create departments:** Manager app -> Team -> add "Sales" and "IT".
3. **Create invites:** Team -> pick department "Sales", role Employee -> **Create invite code**. Note the 8-character code.
4. **Invite yourself as employee:** sign out -> Register -> role **Employee** with that invite code.
5. **Set staffing:** sign back in as manager -> Scheduling -> pick Sales -> set minimum staff per day (e.g. Mon = 2) -> Save staffing.
6. **Assign holidays:** in the employee list, tap a day chip for each employee -> **Save draft** -> check the validation banner -> **Publish**.
7. **Check the employee side:** sign in as the employee -> My Schedule shows the published holiday. Requests -> submit a change request. Manager -> Approvals -> approve it.

## Part 5 — Manager permissions (optional, currently manual)

Manager sub-permissions (scheduling / approvals / employees / audit) are stored in `manager_permissions`. For now, enable them in **Supabase -> Table Editor -> manager_permissions**: find the manager's row (via `member_id` in `organization_members`) and toggle the flags. A UI for this comes in Phase 4.

## Daily loop after the first setup

1. Ask the AI assistant (this chat) to build the next feature — it pushes commits to GitHub.
2. In Colab: `!git pull`
3. Rebuild when needed: `!eas build -p android --profile preview` (free tier: 30 builds/month). JS-only changes can also be tested fast with [Snack](https://snack.expo.dev) — paste screens there and scan the QR with Expo Go.

## Troubleshooting

- **`Invalid API key` in the app** — the `.env` values are wrong or the app was built before `.env` existed. Rebuild.
- **`new row violates row-level security policy`** — you are doing something your role is not allowed to (this is the isolation working). Check your role in `organization_members`.
- **Build fails on dependency versions** — run `!npx expo install --fix` and commit `package.json`.
- **Email sign-up says "Email not confirmed"** — you did not disable "Confirm email" in Supabase Auth settings.
