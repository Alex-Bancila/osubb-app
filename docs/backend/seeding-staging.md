# Seeding staging with demo data

Staging gets its schema automatically and its demo data **on request**. This is how you put the demo data there, why it is a separate deliberate act, and what to check afterwards.

## The gap this closes

Merging to `main` runs `supabase db push`, which applies **migrations only**. `supabase/seed.sql` is not a migration: the CLI runs it on `db reset` and `supabase start`, both local. So every demo task, member and announcement we wrote landed on your laptop and nowhere else — staging had the complete schema and **zero rows**.

That is the worst shape a demo can be in, because nothing looks broken. Every screen renders, every query succeeds, and the app is simply empty. Nobody would notice until the day someone opened the staging URL in front of BC.

The workflow **Seed staging demo data** (`.github/workflows/seed-staging.yml`) applies `seed.sql` to staging with `psql`. It is manual on purpose: staging is shared, and re-seeding replaces the demo dataset. That should be a decision someone makes before a demo, not a side effect of a merge.

## One-time setup: the `STAGING_DB_URL` secret

The workflow needs a direct database connection, which `SUPABASE_ACCESS_TOKEN` does not provide.

1. Supabase dashboard → your **staging** project → **Connect**.
2. Choose **Session pooler** and copy the URI. It looks like
   `postgresql://postgres.<project-ref>:[YOUR-PASSWORD]@aws-0-<region>.pooler.supabase.com:5432/postgres`
3. Replace `[YOUR-PASSWORD]` with the database password (the same one in `SUPABASE_DB_PASSWORD`).
4. GitHub → repo **Settings → Environments → staging → Add environment secret**, named `STAGING_DB_URL` (#110 moved the staging secrets out of the repository level, where any branch's run could read them).

Use the **session pooler** (port 5432), not the direct `db.<ref>.supabase.co` connection: GitHub runners are IPv4-only and the direct host is IPv6-only on current projects. The transaction pooler (6543) is for application traffic, not for scripts that run in one transaction.

⚠️ Set this from a browser or a real terminal. `gh secret set` piped from a non-interactive prompt stores an **empty value** — that trap has already cost us one silent CI skip (house rule 8).

## One-time setup: the `SEED_PASSWORD` secret

The repository is public, so the password of the eight demo logins on staging is not in `seed.sql` (security pass 2026-09-27, finding H3). The workflow passes it to the seed as the transaction-local setting `app.seed_password`, and the seed uses it for every demo account.

1. Generate one: `openssl rand -base64 24` (16 characters to 72 bytes; the workflow and the seed both refuse anything outside that — bcrypt reads only the first 72 bytes).
2. Store it in Bitwarden next to the other staging credentials — that is where demo presenters read it from.
3. GitHub → repo **Settings → Environments → staging → Add environment secret**, named `SEED_PASSWORD`. Same ⚠️ as above: a browser or a real terminal, never a piped `gh secret set`.
4. Run the workflow once (below). Until you do, the accounts already on staging keep whatever password they were seeded with.

To rotate it, change the secret and Bitwarden, then re-run the workflow: the seed deletes and re-creates the demo cohort, so every login picks up the new value.

**Locally** nothing changes: on a local Supabase stack the seed falls back to the local default `parola123`. It recognises "local" by the CLI's published development JWT secret, which no hosted project has; anywhere else, a missing or short password aborts the seed (`seed_password_required` / `seed_password_too_weak`) before its first write. `scripts/check-seed-rerunnable.sh` proves both refusals and the configured-password round trip in CI.

## Running it

**Actions → Seed staging demo data → Run workflow**, then type the staging **project ref** to confirm the target (Supabase → Settings → General → Reference ID), and run.

The job refuses to do anything unless all three are true:

| Check                                           | Fails when                                                                     |
| ----------------------------------------------- | ------------------------------------------------------------------------------ |
| the ref you typed equals `SUPABASE_PROJECT_REF` | you meant a different project, or mistyped                                     |
| `STAGING_DB_URL` contains that same ref         | the URL secret points somewhere else — production, another project, an old one |
| `SEED_PASSWORD` is set, 16 chars to 72 bytes    | the demo-password secret is missing, too short or too long                     |

Then it preflights (are the migrations applied? can this role write `auth.users`?) before writing anything, applies the seed **in a single transaction**, and prints the point totals it produced (a ledger sum per active Member; #936 dropped the `leaderboard` view).

Production is not reachable from here. It is a different project with different secrets and its own manually-approved deploy workflow (#77, #78) — and the only thing that could aim this job at it is putting a production URL in `STAGING_DB_URL` _and_ a production ref in `SUPABASE_PROJECT_REF`. Don't.

## What it actually does

`seed.sql` begins by deleting the **demo cohort** — the eight `@demo.osubb` accounts and the rows they own — and then re-inserts everything. That makes it re-runnable, which matters twice: a demo database that has been clicked through gets restored to a known state, and a rerun after a failure is safe.

The delete order is dictated by the foreign keys and by the live Promotion Candidate refresh, not by taste: ledger → the Role Evaluation graph → `role_history` → Evaluations → activity → Candidates → Assignments → completed-work requests → Presence → Tasks → Campaigns → events → announcements → Form Responses → Resources → Form Instances → Forms → Groups → `auth.users`. Requests come before Tasks because an approved request names the Task its approval created; Campaigns come after them because a Task pins the Campaign it is labelled with.

R67 adds two steps. Presence goes before the Tasks because an entry names the Presence Task its Form paid (`event_presence_entries.task_id`, no `on delete`). That covers the Presence of every demo Event, with its entries, code secret and wrong-code record, and every demo Member's entry at any other Event. The Forms go after the Announcements and Events that carried their instances: Responses to a demo Form or by a demo Member, then demo Resources, then every instance of a demo Form, then the Forms. A tester's Response to a demo Form, and a tester's Presence Task from a demo Event, go with the demo data, as a tester's claim on a demo Task does.

The demo cohort's ledger goes first, before the Promotion Candidates its Task Points list. Between Role Evaluations, `private.refresh_promotion_candidates` lists every Voluntar whose Task Points reach the Voluntar Activ line once the Data limită de intrare is set (#983, R35; R58). Statement triggers on `points_ledger`, `promotion_thresholds`, `evaluation_settings` and `profiles` run it, including on the cleanup's own writes: the updates that clear a demo `updated_by` from the settings tables fire it even when they change no row. When the ledger still came after the Role Evaluation graph, a demo Voluntar listed on staging still had their points when those updates ran. The refresh listed them again after their Candidate had been deleted, and the new row (no `on delete`) made the `auth.users` delete fail on `promotion_candidates_member_id_fkey`. With the demo ledger gone, every later refresh in the cleanup finds no demo Member with Task Points: it can supersede a demo Candidate but never list one. The live Universitate Signal needs no such step. Only an update of `profiles.university` or `profiles.status` opens one, and the cleanup updates no profile.

After the ledger, the Role Evaluation graph (#901): a Role Evaluation a demo account ran pins that account, so its Candidate and Retention Signal Notifications, its Promotion Candidates, its Retention Signals (R58: `retention_signals` names its run) and its threshold hand-overs go, then the run. Promotion Candidates and Retention Signals of a demo Member, a live Universitate Signal among them (it has no run and goes with its Member), Promotion Candidates decided by a demo Member, and threshold or share changes a demo account made, go too. `promotion_thresholds` and `org_settings` are reference data: their rows keep their values and only lose a demo `updated_by`. `evaluation_settings` (R58, the Eligibility Floor, the Membership Cutoff Date and the Points Start Date) is the same: `seed.sql` nulls its `updated_by` when it names a demo Member, and `check-seed-rerunnable.sh` exercises it by having the demo Moderator set the Eligibility Floor before the re-seed. `role_history` rows of a demo Member, or changed by one, go last in that group (R58 dropped the daily promotion job, so only a Role change made by hand leaves them). `scripts/check-seed-rerunnable.sh` proves it: the demo Moderator edits the thresholds and a share, runs an Evaluation of each kind, moves a demo voter away from UBB (a live Signal) and changes a Role, and the seed must still re-run while a non-demo run, Retention Signal and threshold change survive. It also re-seeds while the demo Voluntar is a live Promotion Candidate, with a non-demo BC as the leader the refresh notifies. In the first case a tester's Task evaluation lifted the demo Voluntar over the line, and the re-seed must leave no demo Candidate and no Notification naming one. In the second case the line was lowered to the points the seed itself gives the demo Voluntar, so the seed's own ledger inserts list them again mid-seed, and the re-seed must end with exactly that one Candidate and one Notification.

The scope is deliberately narrow. A real person invited to staging for testing keeps their profile, the tasks they created and the points they earned; only demo rows are replaced. (Their claim on a _demo_ task disappears with that task — the task itself is re-created.)

"Identical" means the data is identical, not the row ids: `tasks.id` and friends come from identity sequences, which keep counting. Nothing in the app depends on a specific id.

Reference data — roles, departments, the rating guide and Task Difficulty levels, `role_capabilities` — is **not** touched. It lives in migrations, because production needs it too (house rule 6).

## After it runs

The job log ends with the point totals and a row count per table. It should match what you get locally after `npx supabase db reset`:

| what                    | count                                     |
| ----------------------- | ----------------------------------------- |
| demo members            | 8                                         |
| campaigns               | 5 (one per real department)               |
| tasks                   | 28 (16 evaluated, 6 of them Presence)     |
| assignments             | 24                                        |
| candidates              | 7                                         |
| activity rows           | 113                                       |
| evaluations             | 17 (one of them reversed)                 |
| ledger rows             | 19                                        |
| completed-work requests | 3                                         |
| events                  | 11 (4 with Presence, 16 Presence entries) |
| announcements           | 9 (2 carrying a Form)                     |
| forms                   | 3 (7 Form Instances, 23 Responses)        |
| resources               | 5 (2 carrying a Form)                     |
| notifications           | 63                                        |

### What the demo Tracker Tasks cover (#296)

The demo dataset is built on the normalized Tracker model (ADR-0007) and carries one Task per approved path, so a role-matrix walkthrough never has to invent data:

- **Origins** — Department (all five real ones), Department Team (`it`, under Diverse), Independent Team (`t-logistica`), and the active Project.
- **Assignment modes** — direct with an Executor from creation; public with an open Queue and nobody in it (in two different Departments); public with a manager-selected Executor and two Members queued behind them (#682: interest only queues, and the manager selects every Executor of a public Task).
- **Lifecycle** — `todo`, `in_progress`, `in_review` after one round of feedback (`review_round = 1`), `completed` on time, `completed` late, `unfulfilled` at Rating 1 (a **negative** ledger row), and `cancelled` with a reason.
- **The awkward ones** — a Task evaluated, reopened and evaluated again (a reversed Evaluation, a `task_reversal` ledger row and a second Evaluation on a second Assignment); an Umbrella whose three Subtasks are completed, in progress and cancelled; a Task duplicated from the unfulfilled one (same title, `duplicated_from_task_id` set); and completed-work requests in all three states, the approved one naming the Task its approval created.

The seed builds Group structure and rosters through the public commands. Its owner-run work-history fixtures are checked against the same invariants as command-produced data. `supabase/tests/demo_seed.test.sql` is what proves the commands _could_ have produced the result: it checks the Evaluation/ledger/Assignment triple on every completed Task, the Queue-closed-before-terminal rule, the `assignment_id` stamping rule on activity rows, and that every Task's creator is somebody `private.require_group_work_manager` would have accepted.

### Forms, Resurse and Presence (R67)

BC writes three Forms in Formulare through `create_form`. Most of the cohort answers them through `send_form_response`, so Răspunsuri has data in every view:

- **Feedback după eveniment** (separate; a scale, one choice, several choices, a paragraph and a short answer). It is placed on the Educațional Announcement _Feedback: Ziua porților deschise_ (3 Responses) and on all four Presence Events below.
- **Înscriere voluntari — Festivalul Studențesc** (separate). It is placed on the Festival's Resource _Înscriere voluntari la festival_, which its Manager `responsabil@` created (3 Responses).
- **Chestionar de satisfacție OSUBB — 2026** (single). One set of answers, carried by the organization Announcement _Chestionarul anual de satisfacție_ (4 Responses) and by the organization Resource of the same name (3 Responses), so its per-loc and per-Group views both have rows.

Resurse also holds three link Resources: one on OSUBB, one on Echipa Logistică (by its Responsible `vot@`) and one on Educațional at Minimum Level 1, which a Recrut does not see.

The four Presence Events all use the feedback Form. Each is inserted with its code window open, run through `set_event_presence`, `presence_code`, `give_presence_code`, `send_form_response` and `remove_event_presence` as the people who would act, then moved to its real day together with every timestamp those commands wrote. The paid Tasks move too, with their Assignment, Evaluation, activity, ledger row and Notification. The seed never writes points: `send_form_response` pays through `private.evaluate_task`.

| Event (Group)                                                                | When                                      | Points                | Who                                                                                                                                                                                   |
| ---------------------------------------------------------------------------- | ----------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ședința de pregătire a festivalului (Festivalul Studențesc 2026)             | now: began 30 minutes ago, ends in 90     | Dificultate 2, Nota 4 | `activ@`, `recrut@`, `bce@` paid (4 each); `vot@` gave only the code. `voluntar@`, `bc@`, `moderator@` and `responsabil@` are not present, so they can give the code live.            |
| Inventarul depozitului după târg (Echipa Logistică)                          | today, ended 3 hours ago; Form still open | Dificultate 2, Nota 3 | `recrut@` paid (2); `activ@` and `voluntar@` owe the Form.                                                                                                                            |
| Training de prim ajutor (Diverse)                                            | a week ago, 17:00–19:00; Form closed      | Dificultate 3, Nota 5 | `recrut@` and `activ@` paid (9 each); `moderator@` sent it and holds `bc_or_moderator`; `vot@` was taken off the list the next morning; `responsabil@` was present and never sent it. |
| Seara de cunoaștere a voluntarilor festivalului (Festivalul Studențesc 2026) | twelve days ago, 18:00–20:00; Form closed | none                  | `voluntar@`, `activ@` (the next morning) and `bce@` sent it and hold `no_points_set`; `recrut@` gave only the code.                                                                   |

The second Event starts five hours before the seed runs, so seeded before 05:00 Romania time it lands on the day before. Its Form stays open either way. Paid Members send the Form on the Event's own day, so every Presence Task is dated on it.

Then sign in to the app as two different demo accounts and confirm the screens differ. All eight use the same password: on staging, the `SEED_PASSWORD` value from Bitwarden; on a local stack, `parola123`.

| Email                    | Role                     | Level | Good for showing                                                     |
| ------------------------ | ------------------------ | ----- | -------------------------------------------------------------------- |
| `recrut@demo.osubb`      | Recrut                   | 0     | the smallest member view                                             |
| `voluntar@demo.osubb`    | Voluntar                 | 1     | a normal member with points and Group memberships                    |
| `activ@demo.osubb`       | Voluntar Activ           | 2     | a sanction on the ledger, and a Project Responsible                  |
| `vot@demo.osubb`         | Voluntar cu Drept de Vot | 3     | Tineret + Secretariat                                                |
| `responsabil@demo.osubb` | Voluntar cu Drept de Vot | 3     | An explicitly appointed Group Manager; the login address is retained |
| `bce@demo.osubb`         | BCE                      | 5     | Diverse + Team `it`: the one BCE-managed Origin                      |
| `bc@demo.osubb`          | BC                       | 6     | organization administration                                          |
| `moderator@demo.osubb`   | Moderator                | 9     | the moderation view                                                  |

⚠️ `bce@` and `moderator@` belong to **Diverse** and Team **`it`** (issue #296), not to a delivery Department. That is deliberate and visible: `private.can_manage_origin` gives Department authority to BC/Moderator and to a **local BCE of that Department** only, so with no BCE inside `edu`/`pr`/`youth`/`fin`/`hr`, every Department Task in the demo is created and evaluated by `bc@` or `moderator@`. The other three authority branches each have exactly one demo Origin: the Department Team `it` (BCE of its parent Department), the Independent Team `t-logistica` (any active member), and the active Project (its lead and its Responsible).

These accounts exist only because clicking through a demo with eight magic links is miserable. `@demo.osubb` is a domain nobody can receive mail at, and real onboarding stays invite-only and passwordless (ADR-0003).

## Doing the same thing locally

`npx supabase db reset` re-applies every migration and then the seed. To re-seed **without** dropping your local database — the same thing the workflow does to staging:

```bash
docker exec -i supabase_db_osubb-app psql -U postgres -d postgres \
  -v ON_ERROR_STOP=1 --single-transaction < supabase/seed.sql
```

⚠️ `--single-transaction` (or `psql -1`) is required, not optional: the seed briefly disables `task_evaluations`' and `task_activity`'s append-only guards around its own demo-cohort cleanup, and that is only safe because a mid-file failure rolls the whole thing back with them. Never pipe `seed.sql` into `psql` without it.

Run it twice; the data will be the same both times. If you change `seed.sql`, check that this still holds — a seed that only works on an empty database is a seed staging cannot use.

**Verify locally:** `bash scripts/check-seed-rerunnable.sh` does the above for you — same content-fingerprint check CI runs on every PR. Prerequisites: Docker running and `npx supabase start` (or `npx supabase db reset`) already applied to the local stack.

## When it goes wrong

| Message                                                                                                                                                                              | What it means                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `The ref you typed is not the staging project ref`                                                                                                                                   | typo, or `SUPABASE_PROJECT_REF` is not set to staging. Nothing was written.                                                                                                                                                                                                        |
| `STAGING_DB_URL does not point at the staging project`                                                                                                                               | the URL secret is for a different project. Nothing was written.                                                                                                                                                                                                                    |
| `Migrations are not applied on this project`                                                                                                                                         | staging never got a `db push`. Merge to `main`, let CI finish, then re-run.                                                                                                                                                                                                        |
| `This database role cannot write auth.users`                                                                                                                                         | you are connected as something other than `postgres` — check the URI's username.                                                                                                                                                                                                   |
| `violates foreign key constraint "tasks_team_id_fkey"` (or `events_team_id_fkey`)                                                                                                    | somebody's non-demo task or event is attached to a demo team (`t-app`, `t-recruti`), so the team cannot be replaced. The transaction rolled back and nothing was written: move that task to another team, or delete it, then re-run.                                               |
| `violates foreign key constraint "tasks_campaign_id_fkey"`                                                                                                                           | somebody's non-demo task is labelled with a demo Campaign, so the Campaign cannot be replaced. Same fix: clear that task's Campaign, then re-run. Nothing was written.                                                                                                             |
| `violates foreign key constraint "completed_work_requests_task_id_fkey"`                                                                                                             | a completed-work request outside the demo cohort names a demo Task. Decide or delete that request first; nothing was written.                                                                                                                                                      |
| `violates foreign key constraint "announcements_form_instance_id_fkey"` (or `announcements_form_id_fkey`, `resources_form_instance_id_fkey`, `event_presence_form_instance_id_fkey`) | somebody's non-demo Announcement, Resource or Event carries a demo Form, so the Form cannot be replaced. Take the Form off that item (or place another), then re-run. Nothing was written.                                                                                         |
| `violates foreign key constraint "resources_group_id_fkey"` (or `form_instances_group_id_fkey`)                                                                                      | somebody's non-demo Resource, or the instance of a non-demo Form, sits in a demo Group. Move or delete that Resource, or take that Form off its item, then re-run. Nothing was written.                                                                                            |
| `violates foreign key constraint "event_presence_points_set_by_fkey"` (or `event_presence_entries_removed_by_fkey`, `event_presence_entries_task_id_fkey`)                           | a demo account set the Presence points of a non-demo Event, or took a Member off its list, so that Event's Presence names the account or a Task it paid. Once a code was given, an Event's Presence goes only with the Event: delete that Event, then re-run. Nothing was written. |
| `password authentication failed`                                                                                                                                                     | the password in `STAGING_DB_URL` is wrong or the secret is empty (see the ⚠️ above).                                                                                                                                                                                               |
| `Secret SEED_PASSWORD is not set` / `seed_password_required`                                                                                                                         | the staging Environment has no `SEED_PASSWORD` secret (or it is empty). See "One-time setup: the `SEED_PASSWORD` secret". Nothing was written.                                                                                                                                     |
| `seed_password_too_weak`                                                                                                                                                             | `SEED_PASSWORD` is shorter than 16 characters, longer than 72 bytes, or the local default. Generate a new one. Nothing was written.                                                                                                                                                |
| Logins fail with a 500 and _"converting NULL to string is unsupported"_                                                                                                              | GoTrue read a null token column. `seed.sql` sets all eight to `''`; if you add a user by hand, do the same.                                                                                                                                                                        |
| Sign-in works but every screen is empty                                                                                                                                              | the **claims hook** is off on staging — the JWT carries no `member_role`, so RLS denies everything. See `docs/backend/auth-config.md` and issue #54.                                                                                                                               |

## Related

- `supabase/seed.sql` — the data itself, with the reasoning for each block
- `docs/backend/auth-config.md` — the auth settings staging needs by hand
- `docs/backend/inviting.md` — how real accounts are created
- Issue **#139** — the gap this closes · **#54** — the staging dashboard checklist
