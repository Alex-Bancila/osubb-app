# BCE runs the Groups below their own — design

- **Date:** 2026-12-12
- **Decided in:** the design session of 2026-12-12 (ruling R68), one question at a time, after a read of everything BCE can and cannot do beside BC on `main` at `86312cc3`.
- **Status:** the rules are decided. Built in two PRs: Part 1 (Groups, points 1–9, #1267) first, then Part 2 (OSUBB-wide Events and Announcements, points 10–15, #1268).
- **Amends:** ADR-0009 §Group Roles ("a Group Manager appoints Group Responsibles"; "the parent's Group Managers appoint a Child Group's") and the #756 rule that only BC and the Moderator make a Group private under a public parent; ruling R49 (OSUBB-wide approval: BCE is exempt); ruling R67 decisions 4 and 7 as read for OSUBB-wide items (BCE reads separate-instance answers there); `CONTEXT.md` **BCE**, **Group Manager**, **Group Responsible**, **Private Group**, **Cerere de aprobare**.

## The request

> "A BCE should be able to create private group under a public parent if they are also a Group Manager. 44, 45, 46 i want to let them do that in the groups they are Managers. When i refer as Group managers i refer as 'Responsabil'."

Items 44–46 of the comparison were the three things a Group Responsible cannot do and a Group Manager can: appoint or remove Group Responsibles, create Child Groups, and change a Group's settings or archive it. Item 21 was making a Child Group private under a public parent, which only BC and the Moderator can do today.

**Vocabulary.** "Group manager" in the request means the **Group Responsible** position: in a Department that is a BCE member, shown as "Coordonator" (ADR-0009, amendment #957). The **Group Manager** position stays what the glossary says (a Department's Vicepreședinte, a Project's Coordonator Principal). "Responsabil" also names the OSUBB Deals team place, so this spec, the code and the tests say Group Responsible.

## Terms used below

- **BCE leader:** a live `activ` Member whose live Role is BCE or higher (level ≥ 5), holding a Group Manager or Group Responsible roster row on some Group. In practice level 5 only: level ≥ 6 already passes every gate below.
- **Home Group:** a Group on which the BCE leader holds that roster row.
- **Reach:** every Group strictly below one of their Home Groups. A Home Group itself is never in its own Reach (it may be in the Reach of a higher Home Group).

## Decisions (ruling R68)

1. **Only BCE and above.** The new powers follow a Group Manager or Group Responsible position held by a Member at BCE rank or higher. A Group Responsible or Group Manager below BCE (a Voluntar's Responsabil de Proiect or Coordonator Principal) keeps exactly today's powers. BC and the Moderator already hold all of this by level and gain nothing.
2. **Only in the Reach, never the Home Group.** A BCE leader appoints, removes, edits, archives and switches privacy only in Groups below the one where they hold their position. Their Home Group (for a Coordonator, the Department itself) stays with its Group Managers and BC, exactly as today. This also means two Coordonatori of one Department can never touch each other's position, and nobody removes themselves.
3. **Group Responsibles in the Reach.** A BCE leader appoints any eligible Member as a Group Responsible of a Group in their Reach, with a title as today. They remove or demote a Group Responsible there **only when that Responsible's live Role is below BCE**. A Responsible at BCE, BC or Moderator rank is out of their reach.
4. **Group Managers in the Reach.** A BCE leader appoints a Group Manager of a Group in their Reach, including at creation (`create_group`'s Manager), and removes or demotes one **only when that Manager's live Role is below BCE** (the rule of point 3). Accepted consequence: a Group Manager they name outranks them inside that Child Group, so it can evaluate their Tasks there, as it already can when the Vicepreședinte names one. The BCE leader can always remove that Manager.
5. **Creating Child Groups.** A BCE leader creates a Child Group under their Home Group or under any Group in their Reach. Today's creation rules stay: the Minimum Level is at least the parent's and at most the creator's own Level, and the creator may pick its category, colour and short name at creation.
6. **Settings in the Reach.** A BCE leader edits what `update_group` writes on a Group in their Reach: name, the two position names, Applications and Application Level, the application form link, Shared Work Visibility and Minimum Level (with today's removal confirmation when it rises). **Structure stays BC-only** for everyone below BC: category, Cup settings, Automatic Membership, the Organization marker, colour and short name (everything `update_group_structure` writes except privacy; see point 8).
7. **Archiving, unarchiving and deleting in the Reach.** A BCE leader archives, unarchives and deletes (under the existing delete-for-good rules) a Group in their Reach, **unless someone other than themselves at BCE rank or higher holds a Group Manager or Group Responsible roster row on that Group or on any Group below it.** Without this, archiving a Project would unseat a BC member point 3 protects.
8. **Privacy, both ways.** A BCE leader creates a Child Group as private under a public parent, and switches an existing Group in their Reach between private and public, behind a confirmation in the page, because a switch changes who sees the Group. Today's privacy rules stay: a Group under a private parent is always private, and a Private Group accepts no Applications. Only privacy moves out of the BC-only structure command; nothing else in it does.
9. **No new Notifications.** Creating, archiving, unarchiving, deleting, editing a Child Group or switching its privacy tells nobody new. A Member appointed or removed is told, as today. The Vicepreședinte sees the changes in Administrare → Grupuri.

## Part 2 — OSUBB-wide Events and Announcements (ruling R68, continued)

> "also i want to give access to every osubb wide event, a BCE should be able to create one, edit one, add a form to it, give points to it and see the form responses to every osubb wide event" — and then: "also do the same thing for announcements as for events".

An **OSUBB-wide** item is an Event or Announcement on the Organization Group, or an Announcement posted on any Group with the organisation Audience (R49). Part 2 follows the **rank**: every live `activ` Member at BCE rank or higher. Part 1's Reach plays no role here. Every BCE member holds a Group position (Alex, 2026-12-12), so nothing here caters for one without: picking a Form already needs a Group position (`forms_read`), and that stays as it is.

10. **No approval for BCE.** For OSUBB-wide Events and Announcements, BCE counts as BC under R49: what a BCE member creates is published at once, and their content edit keeps an approved item approved (it no longer goes back to pending). Below BCE nothing changes. Approving or rejecting other people's requests stays BC's and the Moderator's (Cereri de aprobare).
11. **Every OSUBB-wide Event on the Organization Group.** A BCE member creates one, edits any one, attaches a Form to it, hands out its presence code and gives presence points on it, and cancels any one. They **delete for good only their own**; another author's Event is deleted only by BC and the Moderator. "Every" means every one they can read: an Event at Minimum Level 6 stays invisible to them. The rule that BC members and the Moderator receive no presence points stays.
12. **Form answers on those Events.** A BCE member reads the answers of every **separate-instance** Form placed on an OSUBB-wide Event. A **single-instance** Form's answers stay with whoever reads them today, wherever it is placed: BC, the Moderator and, since R69, its Form's writers (R67 decision 7); so does deleting answers for good.
13. **Announcements on the Organization Group, the same way.** A BCE member publishes one, edits any one, attaches a Form to it and reads its separate-instance answers, and deletes for good only their own. An Announcement has no cancel. Deals (R45) keep their own OSUBB Deals team rules.
14. **An organisation-Audience Announcement on another Group stays that Group's.** Point 10's approval exemption applies to it, but editing and deleting it stay with that Group's Managers and Responsibles, BC and the Moderator, exactly as before R68 (authorship alone grants nothing on a local Group's Announcement).
15. **Pins.** A BCE member pins and unpins any OSUBB-wide Announcement they can edit (every one on the Organization Group, and an organisation-Audience one on a Group they lead). The BC-only pin guard moves to BCE.

### Part 2 as built (#1268)

One migration, `20261213001500_bce_osubb_wide_items.sql`, moves the level-6 thresholds of points 10–15 to level 5 in place: `private.stamp_approval`, `private.can_manage_event`, `private.can_manage_announcement`, `private.guard_announcement_pin` and `private.form_instance_reader_ids`. Two things needed more than a threshold:

- **Presence points.** Setting them read `private.can_award_in_group`, which is the Group's work managers; nobody below BC manages work on the Organization Group. A new `private.can_award_presence` adds level 5 on the active Organization Group for Presence alone, so a BCE member still adds no other completed Task there, and `private.presence_points_outcomes` pays the points such a setter set.
- **Deleting for good.** `delete_event` refuses another author's Organization Event below level 6 with the new `42501 event_delete_forbidden`, and `update_event` refuses to move one off the Organization Group (`42501 event_move_forbidden`), which would otherwise make it theirs to delete; the edit sheet offers only its own Group there; `announcements_delete` now reads `private.can_delete_announcement`, the edit rule less a BCE member on another author's Organization Group Announcement.

The page follows: `seeLeadership` (live rank BCE+) opens Editează, the pin and Presence points on those items, and `mayDeleteEvent` / `mayDeleteAnnouncement` hide Șterge where the server refuses it. A BCE member manages, and reads the answers of, only a published item: a Cerere de aprobare stays its author's, BC's and the Moderator's. A BCE author's correction of an item rejected before R68 asks again instead of staying rejected. Because more people now edit Organization Events, an Event's own Announcement never loses a Minimum Level raised on it alone (it takes the Event's level while it followed the Event, otherwise the higher of the two), and the points preview refuses a cancelled Event as setting the points does. Point 12's level read also requires the Announcement's Minimum Level, so a separate set on a BC-only Announcement stays unread. Tests: `supabase/tests/bce_osubb_wide_items.test.sql` (59), with a mutation check for each threshold; the approvals suites now ask with an Activ Group Manager.

## What does not change

- Everything a BCE member gets by rank alone (Voluntari, Clasament, Tracker membru, reading Tasks, Resources and RSVP answers, Grupuri preferate).
- Every other BC-only power in the 2026-12-12 comparison: Roles, Membership Status, invitations, member data and deletion, top-level Groups, seeing every Private Group, work in every Group without a position, deciding OSUBB-wide approval requests, writing Forms and single-instance answers, Portofoliu Interne, settings, the Adherence Message, Confidențialitate, Deals Coordonator, Atribuții.
- Task, Completed Work and presence rules between Group Managers and Group Responsibles (items 47–50 of the comparison).
- Group Managers below BC keep what they hold today in their own Group and below. Points 3, 4 and 7's rank protection limit only the new powers, never an existing Manager's.

## Backend sketch (for the plan, not decided detail)

- One helper, e.g. `private.bce_reach(p_group_id, p_actor)`: true when the actor is live at level ≥ 5 and holds a `manager` or `responsible` row on a Group in `path` of `p_group_id` other than `p_group_id` itself. It reads the live Profile and roster, never claims.
- `set_group_role_impl`: in both tiers, admit a caller in Reach; when the write removes or demotes a `manager` or `responsible` row, refuse a target at live level ≥ 5 unless the caller is level ≥ 6 or passed today's gate. Root Groups are never in anyone's Reach, so BC keeps appointing their Managers.
- `create_group_impl`: admit a parent the caller manages today or a parent where the caller holds a position at BCE rank (Home Group or Reach); the private-under-public refusal accepts that caller too.
- `update_group_impl`, `archive_group_impl`, `unarchive_group_impl`, `delete_group_impl` and their previews: admit a caller in Reach; archive and delete add the point-7 check under the same locks.
- Privacy: either a narrow command (`set_group_private`) or a carve-out in `update_group_structure_impl` that lets a Reach caller change `is_private` alone. The plan picks one; the one-command-per-intent convention favours the narrow command.
- Lock order and error vocabulary per `docs/backend/conventions.md`: refusals stay `42501 group_manage_forbidden`; a new reason only for the point-7 protection if the page needs to explain it.
- `private.my_capabilities_impl` needs nothing new if the page derives the powers from the roster and `seeLeadership`; otherwise one flag.

## Frontend sketch

- `app/src/queries/groups-admin.ts` (the per-Group permissions, `appointManager`, `archive`, `editMinLevel`, `manageGroup`) learns the Reach for a viewer at BCE rank.
- The private switch and its confirmation, in the Group settings sheet for a Reach viewer; the Create Group dialog offers "Grup privat" to a Reach viewer under a public parent.
- Removal and demotion buttons hide for a target at BCE rank or above; archive and delete explain the point-7 refusal.

## Tests (pgTAP, same PR)

Per point: a BCE Coordonator of a Department does it in a Child Group and a grandchild; is refused in the Department itself; a Voluntar Group Responsible is refused everywhere; a BCE Member with no position is refused; a stale-token BCE demoted to Voluntar is refused. Protections: removing a BCE or BC Responsible or Manager in a Child Group is refused; archiving or deleting a Child Group with another BCE+ position holder in it or below is refused, and allowed when the only one is the caller. Privacy: private under public at creation, switch both ways, switch to public under a private parent refused. Mutation: reverting the Reach helper's level check, or point 3's target-rank check, must fail a named assertion.

## Docs to touch when built

ADR-0009 amendment (R68), `CONTEXT.md` (**BCE**, **Group Manager**, **Group Responsible**, **Private Group**), `CLAUDE.md` status line, and the Privacy Notice only if a reader finds a sentence there that names who makes a Group private (none expected).
