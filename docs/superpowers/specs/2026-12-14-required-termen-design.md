# A required Termen on Announcements and Deals — design (ruling R71, 2026-12-14)

## Intent

Some Announcements still look active a week or more after they were published, because their author set no Termen, and an Announcement without a Termen is never expired (R62). From now on every Announcement and every OSUBB Deal carries a Termen. As a threshold, one that still has none expires one week after it was published.

## Goals

- Nobody can publish or save an Announcement or a Deal without a Termen: not in the compose form, not on edit, not by a direct write.
- Every existing Announcement and Deal without a Termen gets one: its publish moment plus seven days.
- An all-day Event's own Announcement, which R63 left without a Termen, gets the end of the Event's last day.

## Non-goals

- No cap on how far away a Termen may be.
- No change to what "expired" means: the Termen expirat list (R62), a Deal hidden from everyone but its team after its Termen (R45) and the day-before reminder (R53) keep reading `deadline` as they do today.
- The "not in the past when posted" rule (R8, #909) stays as it is.

## Approaches

- **A, chosen: the Termen becomes a required column, filled once.** One migration sets `deadline = published_at + interval '7 days'` on every row where it is null, then makes the column `not null`. Every reader already works off `deadline`, so nothing else learns a new rule.
- **B, not chosen: required for new writes only, plus a computed "expires one week after publishing" rule.** Old rows keep no Termen, but the feed, Deal visibility and the unread count would each need a second rule that only ever applies to rows written before today.

A won because once the Termen is required, "no Termen" exists only in today's data, and filling it in once is exactly the one-week threshold.

## Accepted consequences

- An old post shows a Termen its author never typed. Most of them are already past it and sit under Termen expirat.
- A post published in the six days before the migration gets the usual day-before reminder for its new Termen.

## The how

- **Server.**
  - A migration dated after `main`'s newest backfills the null rows (Announcements and Deals alike), then sets `announcements.deadline` `not null` with the default `now() + interval '7 days'`: a direct write that leaves the column out (test fixtures, scripts) gets the one-week threshold, while the forms always send a Termen.
  - `private.guard_announcement_settings` names the rule first, `23514 announcement_deadline_required` on an insert that sends no Termen or an update that clears it, so the writer hears it rather than a bare not-null violation. It is its own reason, not the Task's `deadline_required`, whose copy names a Task.
  - The column comment says required.
  - `create_event`, `approve_event` and the Event-follows sync stop writing `null` for an all-day Event and write its `ends_at` (the exclusive midnight after its last day). Each body is rebuilt from `main`'s latest version.
- **Frontend.**
  - The Announcement and Deal schemas (`app/src/lib/schemas/announcement.ts`, `deal.ts`) refuse a missing Termen with a Romanian message on the field.
  - The compose and edit sheets mark Termen required and drop any "clear" control.
  - The generated types make `deadline` a string.
- **Data.** `supabase/seed.sql` gives every demo Announcement and Deal a Termen and stays re-runnable.
- **Docs.** `CONTEXT.md`: Announcement and Deal say a required Termen, and R63's "none for an all-day Event" becomes "the end of its last day". `CLAUDE.md` gets a status line.
- **Tests (pgTAP + vitest).**
  - An insert or update without a Termen is refused with `announcement_deadline_required`; one that leaves the column out gets now + 7 days.
  - No null Termen is left after the migration.
  - An all-day Event's Announcement carries the Event's end, on create, approve and edit.
  - Each schema refuses a missing Termen.
  - Each test fails if its part is reverted.

## Left to the builder

- The exact Romanian wording of the required-field message (follow the existing `deadline_in_past` copy).
- (Settled: `published_at` is `not null` on every row, a pending one included, so the backfill needs no fallback.)
