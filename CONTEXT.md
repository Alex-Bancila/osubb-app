# OSUBB App — Domain Context

The shared language for the OSUBB app. Use these terms consistently in product discussions, issue titles, tests, and user-facing Romanian copy. Architectural and implementation decisions belong in `docs/adr/`, not in this glossary.

## Organization

**OSUBB**:
Organizația Studenților din Universitatea Babeș-Bolyai, the student NGO whose internal work this application supports.

**BC**:
Biroul de Conducere, the organization’s highest operational leadership group. Every active BC member, like the Moderator, grants and removes the BC and Moderator Roles, changes the Membership Status of a Member holding either, and invites new Members at either rank. The organization always keeps at least one active BC member: whoever removes the last one names who replaces them in the same change. Every active BC member is a member of every Group by that Role (a Membru de drept), yet receives no Task, Event or Announcement Notification through that membership; only what asks them to decide, concerns them personally, or comes with a position they hold reaches them. A BC member may hold the Group Manager or the Group Responsible position of any Group or Child Group — each Department's Vicepreședinte is a Manager, and in Biroul de Conducere the Responsible title is the Board Title — and that position brings the Group's notices as it would for anyone: its Tasks, Events and Announcements, for that Group and every Group below it (ruling R42, 2026-10-07). A BC member who holds a Board Title is named by it wherever the app names their Role.

**BCE**:
Biroul de Conducere Extins, the extended leadership group immediately below BC. A Department's Group Responsibles are its BCE members, each under their own display name. A BCE member who holds a Board Title is named by it wherever the app names their Role. A BCE member who holds a Group Manager or Group Responsible position runs every Group below that Group, their Reach (ruling R68). Every BCE member also runs every OSUBB-wide Event and Announcement of the Organization Group as BC does, except deleting another author's for good (ruling R68 part 2), and publishes OSUBB-wide without a Cerere de aprobare.

**Board Title** (Funcția în OSUBB):
The display name of a BC or BCE member's function — Președinte, Vicepreședinte Executiv, Coordonator IT — held as their Group Responsible title in the Biroul de Conducere Group (decision D1, #824) and shown wherever the app names their Role.
_Avoid_: function, position

**Vicepreședinte**:
The display name of a Department's Group Manager: the BC member who runs that Department.
_Avoid_: BCE (as the Department's Manager), department head, coordinator

**Moderator**:
The highest Role, a transferable seat held by the IT Coordinator. BC members and the Moderator grant and remove it, never on themselves; the organization always keeps at least one active Moderator, so whoever removes the last one names the replacement in the same change, and may name themselves. BC members and the Moderator change the Membership Status of a BC member or a Moderator; taking the last active holder of either rank out of Activ names the replacement the same way. Like a BC member, the Moderator is a Membru de drept of every Group and receives no Notification through membership; unlike one, the Moderator holds no Group position.

**Atribuție** (BC Assignment):
A named BC responsibility area, independent of Roles and Group positions (ruling R44, 2026-10-07, amended by R47 on 2026-10-11). Every BC member and the Moderator hold its powers by default; nobody is its holder. The first is OSUBB Deals: any BC member or the Moderator picks a Coordonator (a BCE member) and a Responsabil (any active Member); the Coordonator can do everything except pick the Coordonator; the Responsabil publishes Deals and manages their own. Nothing dissolves the team.
_Avoid_: Feature, permission, role, Group position

**AG / AGO**:
Adunarea Generală / Adunarea Generală Ordinară, where voting members make organization decisions. In the application the Adunarea Generală is a Group with Automatic Membership at Minimum Level 3, created and named by BC; a Member joins it by gaining Drept de Vot and leaves it only when BC withdraws that Role.

## Members and structure

**Member**:
A person recognized as part of OSUBB. A Member has one organizational Role, one Membership Status, and belongs to Groups, holding a Group Role in each.
_Avoid_: User, account, volunteer when referring to every possible role

**Role**:
One of the seven organization-wide ranks: Recrut, Voluntar, Voluntar Activ, Voluntar cu Drept de Vot, BCE, BC, or Moderator. A higher Role holds every attribute of the Roles below it. Coordonator Principal and Responsabil are Group Roles, not Roles.
_Avoid_: Rank, grade, position; Membru Activ; Role alone where a Group Role is meant

**Level**:
The number attached to a Role: 0, 1, 2, 3, 5, 6, or 9; 4 is no longer used. Level decides what a Member may see or join across OSUBB; authority inside a Group comes only from a Group Role.

**Membership Status**:
Whether a Member is active, inactive, or alumni. Only an active Member may perform organization work in the application.
_Avoid_: Task status

**Nickname**:
The short name a Member chooses for themselves, shown wherever the application names them; when unset, the full name stands in. A Member changes their own Nickname; BC and Moderator may change anyone's. The full name itself is changed only by BC or Moderator.
_Avoid_: Display name, alias, username, handle

**Member Card**:
The summary opened from any Member's name: Nickname, full name, Role, join date, Universitate, and Groups. Contact details appear only to viewers already allowed to read them; Task Points and rank never appear.
_Avoid_: Profile pop-up, tooltip, user card

**Universitate**:
The university a Member studies at, chosen from a list on which Universitatea Babeș-Bolyai is one entry among the others; every Member is a student somewhere. BC or the Moderator records it, their own from Profil included; the Member reads it in Profil, under Date personale, and on the Member Card. Only a Member whose Universitate is Universitatea Babeș-Bolyai may hold Voluntar cu Drept de Vot, a rule of the organization that never changes; an unknown Universitate never counts as UBB.
_Avoid_: Faculty, school, "UBB student" as a flag, "Nu sunt student"

**Group**:
A named body of OSUBB people and work, created by BC or Moderator with its own name and settings. A Group holds one roster of Members with Group roles and one Minimum Level. Departments, Teams, Projects, and the Adunarea Generală are Groups; every Task Origin and Event Scope is a Group. A Group is active or archived. Archiving takes the Groups below it too, keeps their history and rosters, cancels their future Events and declines their pending Applications; an archived Group cannot be changed. Whoever may archive a Group may unarchive it: it comes back with the archived Groups below it, but cancelled Events and declined Applications stay as they are, and a Child Group cannot come back while its parent is archived (ruling R65, 2026-10-24). Administrare lists archived Groups under Arhivate.
_Avoid_: Scope, structure, org unit, entity, "restore" or "reactivate" for unarchiving

**Child Group**:
A Group created inside a parent Group and overseen by the parent's Group Managers; a Child Group may have Child Groups of its own, to any depth. Its parent is chosen at creation and never changes; a wrongly placed Group is archived and created again, or deleted for good by whoever may archive it (ruling R38). A Department Team is a Child Group of its Department; a Child Group's Task Points count toward the Department Cup of its nearest competing ancestor when every Group on the path is set to count.
_Avoid_: Sub-team, child team, nested team

**Group Category**:
The presentation label chosen when a Group is created: Department, Project, or Team. It pre-fills the Group's settings and names it in the interface; no authority or visibility rule depends on it, and one setting does: only a Group in the Department category may be set to compete in the Department Cup (ruling R52, 2026-10-13).
_Avoid_: Kind, type, group type

**Minimum Level**:
The lowest Level allowed to join a Group or to discover it and what it publishes, such as its Events. A Child Group's Minimum Level is at least its parent's, an Event may raise it to any Role but never lower it (ruling R57), and a creator cannot set it above their own Level. A public Task has its own Minimum Level (ruling R57): the lowest Level that sees it as an Opportunity or through Shared Work Visibility and may join its Candidate Queue — any Role for an organisation-wide Task, from its Group's Minimum Level up for a local one. Only a Member at or above both the old and the new value changes it (the Moderator excepted); a Group Role on the path still reads the Task below it. A Form's Minimum Level is another gate (ruling R67): the lowest Level that sees the Form in Formulare and may place it, never a limit on who answers.
_Avoid_: Min level, access level, role gate

**Group Role**:
The position a Member holds in one Group: Group Manager, Group Responsible, or ordinary membership. The same three positions exist in every Group.
_Avoid_: Project role, team role, local role

**Group Manager**:
A Member appointed to run a Group: its roster, Group Responsibles, Child Groups, work, and Events. BC or Moderator appoints the Group Managers of a top-level Group; the parent's Group Managers appoint a Child Group's, and the position carries down to every Group below. The Group's settings give the position its display name, such as Vicepreședinte for a Department or Coordonator Principal for a Project; each holder may also carry a function name of their own, such as Coordonator Marketing, pre-filled from it at appointment, and shown before it (#967). A Group with no Group Manager is run by the Group Managers of its nearest ancestor that has one, or by BC and Moderator. A Group Manager below BC never evaluates the Task of a BC member or of the Moderator, nor decides their completed work: only BC and the Moderator do (#1180).
_Avoid_: Lead, leader, coordinator, owner; Manager alone where it could be read as Task Manager

**Group Responsible**:
A Member appointed by a Group Manager to manage the ordinary members, their work, and the Events of a Group and every Group below it, under a custom display name. The Group's settings give the position its display name, such as Coordonator for a Department's BCE members; each holder still carries a title of their own, pre-filled from it at appointment, and shown before it. A Group Responsible never manages or evaluates the Tasks of a Group Manager or of another Group Responsible, and below BC never evaluates the Task of a BC member or of the Moderator (#1180). At BCE rank or above, a Group Responsible also runs the Groups below theirs as a Group Manager would (their Reach), but never changes the position of a holder at BCE rank or above there (R68).
_Avoid_: Deputy, sub-manager, co-lead

**Reach**:
The Groups strictly below a Group where a Member at BCE rank or above holds a Group Manager or Group Responsible position (their Home Group). In their Reach they change settings, appoint and remove Group Managers and Group Responsibles below BCE rank, create, archive and delete Child Groups, and switch privacy; their Home Group itself stays with its own Group Managers and BC (ruling R68).
_Avoid_: Scope, domain, subtree powers

**Appointment**:
A Group Manager, Group Responsible, BC, or Moderator adding a Member to a Group directly. Provisioning uses an Appointment to place a new Member in their initial Department.
_Avoid_: Assignment (a Task term), invite, enrolment

**Application**:
A Member's request to join a Group that accepts applications, made at or above the Group's Application Level and accepted or declined by a Group Manager or Group Responsible. A Group may instead point applicants to an external form through an Attached Link; joining then happens by Appointment.
_Avoid_: Join request, call form, candidature (a Task term)

**Application Level**:
The lowest Level allowed to apply to a Group, never below its Minimum Level. A Member below it may still be placed by Appointment.
_Avoid_: Apply level, join level

**Shared Work Visibility**:
A Group setting under which every member sees every Task of the Group, not only their own. It is pre-filled on for the Team category and off for the others; it never grants management authority.
_Avoid_: Team visibility, open board, transparency mode

**Automatic Membership**:
A Group setting under which every active Member at or above the Group's Minimum Level belongs to it. The roster follows each Member's Role, is never edited by hand, and accepts no Applications; Group Roles are still appointed. Automatic members are members everywhere a membership shows (the roster and its count, Grupurile mele, the Group filters), marked Automat.
_Avoid_: Derived roster, virtual group, implicit membership

**Private Group**:
A Group setting under which the Group, every Group below it, and their Tasks and Events are visible only to their members, to the Group Managers and Group Responsibles on its path, and to BC and Moderator. A Private Group accepts no Applications and offers no organization-wide Opportunity; a Member enters it by Appointment and sees it from that moment. BC and the Moderator set it on any Group; a BCE leader on a Group of their Reach and at creation under their Home Group (R68).
_Avoid_: Hidden group, secret group, invite-only group

**Group Members**:
The members of a Group: its roster rows, its automatic members under Automatic Membership, and every active BC member and the Moderator as Membri de drept. One definition serves every roster, count and Group filter; the Clasament still ranks only the Roles below BCE.
_Avoid_: Roster when the automatic members or the Membri de drept are meant

**Membru de drept**:
A BC member or the Moderator in their standing as a member of every Group by their Role, listed apart at the end of each roster and never removed from it. It carries no Notification: a Membru de drept is not in the Group Audience that Notifications reach. A BC member who also holds a position (Group Manager or Group Responsible) on a Group or on one above it is reached through that position, never through this standing (ruling R42).
_Avoid_: Ex officio member, board member of the Group

**Group Audience**:
Every active Member of a Group or of any Group below it, whether through a roster row or through Automatic Membership; the Membri de drept are not part of it. A Group's Announcements, its new Events and every content change to them (ruling R53) reach its Group Audience, except BC members and the Moderator, who are never notified through it — save a BC member who holds a Group Manager or Group Responsible position on that Group or on a Group above it, who is notified as any position holder is (ruling R42) — and a Member's Relevant Events are those of the Groups whose Audience they are in. A BCE, BC or Moderator who unselected the Group in their Grupuri preferate is not notified through it either, unless the Announcement is critical or they hold a position on its path (ruling R43). Task notifications never use it; they target the Executor, the Task Manager, and the Candidates.
_Avoid_: Recipients, subscribers, the roster when Automatic Membership is meant

**Organization Group**:
The root Group named OSUBB, with Automatic Membership at Minimum Level 0, so every active Member belongs to it. Organization-wide Events and Opportunities are its Events and Opportunities.
_Avoid_: Org scope, org pseudo-department, everyone group

**Department**:
A top-level Group in the Department category: Educațional, Imagine & PR, Tineret, Financiar, or Resurse Umane, which compete in the Department Cup; or Diverse and Secretariat, which share every Department setting except competing.

**Diverse**:
The Department hosting the IT and Interne Department Teams. Its Cup setting is off, so it never competes in the Department Cup.

**Secretariat**:
The organization's secretariat, a Department whose Cup setting is off, so it never competes in the Department Cup.

**Project**:
A top-level Group in the Project category, independent of Departments and never in the Department Cup. Its Group Manager is the Coordonator Principal; its Group Responsibles carry custom names. Any Member may belong to a Project.

**Coordonator Principal**:
The display name of a Project's Group Manager, appointed by BC or Moderator.
_Avoid_: Project Lead, leader, team lead

**Responsabil de Proiect**:
A Group Responsible of a Project, shown under the custom display name chosen at appointment.
_Avoid_: Project Responsible, project manager

**Team**:
A Group in the Team category: a Child Group of any other Group, or an Independent Team with no parent.

**Department Team**:
A Child Group of a Department in the Team category, overseen by the Department's Group Managers.

**Independent Team**:
A top-level Group in the Team category with no parent Group and no Group Manager: every member is a Group Responsible, so they jointly manage its planned work while BC or Moderator manages its roster and evaluates their Tasks.

**Interne**:
The Vicepreședinte Interne and Echipa Interne, a Department Team of Diverse. Its members track AG eligibility and voting-right information as Group Responsibles of the Adunarea Generală. The Vicepreședinte Interne works the Role Evaluations and their settings from Portofoliu Interne, as any BC member or the Moderator may.

## Task Tracker

**Task**:
A planned or recognized unit of OSUBB work with one Origin, one Audience, one Assignment Mode, and a defined lifecycle.

**Task Origin**:
The Group that owns a Task. Every Task has exactly one Origin.
_Avoid_: Scope when ownership is meant

**Task Audience**:
Whether a public Task is visible and joinable only by the Origin Group's members or by every active Member, in both cases at or above the Task's Minimum Level (ruling R57); a directly assigned Task carries the local Audience.
_Avoid_: Visibility, scope

**Assignment Mode**:
Whether a Task is assigned directly to one active Member or offered publicly through the Candidate Queue.

**Campaign**:
A label owned by one Group that tags Tasks and Events whose Origin is that Group or any Group below it. A Campaign filters the Tracker, the Calendar, the Leaderboard, and the Department Cup; it is not an Origin, has no roster, earns points only through its Tasks, and is managed by the owning Group's Managers and Responsibles.
_Avoid_: Campaign as a Task Origin

**Work Filter**:
The one filter every page uses to narrow Tasks, Events, Campaigns, and Leaderboard rows: a top-level Group, then a Group below it, then a Campaign, then a date range. Choosing a Group always means that Group and every Group below it; the Campaign choices are those able to tag a Task in the chosen Group. The date range reads a Task's deadline, an Event's start, or the day Task Points were awarded.
_Avoid_: Origin filter, scope filter, search when the filter is meant

**Umbrella Task**:
A Task that groups Subtasks one level deep. It has no Executor, Candidate Queue, Difficulty, Rating, or Task Points and is completed by its Task Manager only when every Subtask is terminal.

**Subtask**:
An ordinary Task whose Origin is inherited immutably from its Umbrella Task.

**Task Manager**:
The Member who created a Task, recorded by the server. They receive the Task's manager notifications; when they are the actor or no longer active, the Managers of the nearest Group on the Origin's path that has a Manager receive them instead (else its peer Responsibles), a BC member's position counting like anyone's (ruling R42) and the Moderator's never, and nobody when no such manager is left.

**Executor**:
The one Member currently accountable for completing a Task.
_Avoid_: Assignee for the current accountable person

**Assignment**:
A historical record of a Member serving as a Task’s Executor. A Task may have several Assignments over time but at most one active Executor.

**Opportunity**:
A public Task whose Candidate Queue is open to eligible Members: its Audience, at or above its Minimum Level.
_Avoid_: Open status

**Candidate**:
A Member who has expressed interest in a public Task and is waiting, selected, withdrawn, or closed in its queue.

**Candidate Queue**:
The arrival-ordered list of every Member who expressed interest in a public Task. Nobody becomes Executor by arriving first: the Task Manager selects the Executor from the queue, and selects again when an Executor gives up.
_Avoid_: Waitlist, first come first served

**Give Up**:
An Executor’s recorded decision to leave a Task before review, with a required explanation and preserved history.

**Task Status**:
The current lifecycle stage: To do, In progress, In review, Completed, Unfulfilled, or Cancelled.
_Avoid_: Open and Overdue as statuses

**Overdue**:
An unfinished Task whose deadline has passed. Overdue is a condition derived from time, not a lifecycle stage. A Task completed after its deadline is shown as completed late.

**Feedback pending**:
The derived condition of an In-progress Task that a Reviewer returned with a note. It is shown as a badge and filter, never stored as a status.

**Unfulfilled**:
The terminal outcome of an overdue Task evaluated as not delivered. It carries Difficulty and Rating like a completion and may award zero or negative Task Points to the Executor.
_Avoid_: Failed

**Submission Note**:
The optional note an Executor attaches when submitting a Task for review, with at most one Attached Link. It is part of the Task's history and is what the reviewer reads first.
_Avoid_: Feedback (the reviewer's note), completion description, comment

**Attached Link**:
A labelled external address shown as a button under its label and, in a details view, as "Deschide: <etichetă>". An Announcement or a Task carries up to ten Attached Links; a Submission Note or a Group's application form carries one (ruling R46, 2026-10-07). It stays the place for an item's materials even where the text can carry a Text Link.
_Avoid_: Form link, URL field

**Formatted Text**:
The body of an Announcement or Deal, the description of a Task, the description of an Event and the Adherence Message (ruling R66), which their author may style with Titlu, Subtitlu, Citat, bold, italic, strikethrough, highlight, bulleted and numbered lists and Text Links. Every other text field (notes, reasons, the Submission Note, a Cerere's description) stays plain text. Wherever a Notification, a push, an email or a short preview carries Formatted Text, it carries its words without the styling.
_Avoid_: Rich text, Markdown (the storage, not the concept)

**Text Link**:
An http(s) address inside Formatted Text: either the address as pasted or typed, or words the author turned into a link. It opens in a new tab, or inside the app when it points to the app. Unlike an Attached Link it has no button of its own.
_Avoid_: Inline link, hyperlink

**Task Activity**:
The immutable chronological history of Task lifecycle, assignment, queue, evaluation, and cancellation events.

**Evaluation**:
The final review that sets Difficulty and Rating together and determines Task Points for the active Executor. Difficulty is not proposed at creation.

**Difficulty**:
One of ten levels of how demanding a Task is ("Dificultate"): one to five stars (levels 1–5), the Bronz, Argint and Aur medals (6–8), and Responsabil (9) and Coordonator (10), shown by name. Each level carries base points — the stars 1–5, the medals 6, 7 and 8, Responsabil 15 and Coordonator 20 (#985).

**Rating**:
A 1–5 assessment of the quality of completed work. The app shows and chooses it as a plain number ("Nota 4"), never as stars.

**Task Points**:
Points produced by an evaluated Task: its Difficulty's base points × the Rating multiplier (Nota 1 → −1, 2 → 0, 3 → 1, 4 → 2, 5 → 3), so a Coordonator Task rated 5 earns 60 and rated 1 loses 20. They belong only to the evaluated Executor.

**Points Ledger**:
The append-only history of every change contributing to a Member’s Personal Score.

**Personal Score**:
The total visible to an individual Member from their own Points Ledger entries, counted from the Points Start Date.

**Points Start Date** (Data de început a punctajului):
The day from which every points total in the application counts: the Personal Score, the Leadership Leaderboard, the Department Cup and Campaign totals sum only the Task Points and Sanctions dated on or after it. Earlier Tasks keep their own points and stay in the Member's history; they are simply not summed. A completed Umbrella Task, which earns no points itself, still counts in a Campaign's completed-Task count, by its own completion day. BC or the Moderator sets it from Portofoliu Interne, typically on the day a new BC takes office, every change audited. Every figure that leaves older points out says from when ("din 01.10.2026"). Only the Leadership Leaderboard's and the Department Cup's Work Filter on Clasament, and Tracker membru's as its view of one Member, may look back before it, on purpose. Role Evaluations ignore it: their Evaluation Period is explicit. The live Promotion Candidates, and the progress Profil shows toward the threshold, count from the later of it and the day after the last Voluntar Activ Role Evaluation.
_Avoid_: Reset, points reset, season start, mandate start when the date is meant

**Leadership Leaderboard**:
A BCE/BC/Moderator view of Members ordered by Task Points only, counted from the Points Start Date unless its Work Filter asks for an earlier day.

**Department Cup**:
A BCE/BC/Moderator comparison of Task Points earned from the Points Start Date (or, on the Clasament page, from an explicit earlier "De la", the same lookback as the Leadership Leaderboard) in the top-level Groups set to compete and in every Group below them set to count toward them. Only a top-level Department may be set to compete (ruling R52, 2026-10-13); Project and Independent-Team work never contributes.

**Completed-work Request**:
A Member’s request to recognize work already completed for one Origin. A Member may file it for any active Group they can see whose Minimum Level they meet, member of it or not (ruling R64, 2026-10-23); a Private Group they are not in stays hidden and is refused like an unknown Group, and no Group of Automatic Membership other than the Organization Group takes one (nobody works "for" the Adunarea Generală). The Request is decided by that Group's own deciders, as any other. Approval creates the completed Task, Assignment, Evaluation, and Task Points together; the decider may first change the Task's title, details, Group, Attached Link and Campaign. A Group's managers can also add such a completed Task directly, without a Request, for any active Member at or above the Group's Minimum Level, member of the Group or not (ruling R51, 2026-10-13) — never for themselves, a BC member or the Moderator, and a Group Responsible never for a Member who holds a Manager or Responsible role on that Group's path; its points count for the Group the work was done for.
In the app the Requests are **Cereri**: a view of Taskuri, not a page of its own, reached with the Taskuri · Cereri toggle by every Member: a volunteer files there, leadership and the Group Managers decide there. Administrare → Cereri is a different thing: Group Applications.
_Avoid_: Award request, new-task request, `task_requests`

**Legacy Import**:
The one-time copy of OSUBB's pre-app Google Sheets Task Tracker into the application (2026-10): each sheet row completed on or after 2026-02-01 became a terminal Task dated on its completion day, with its Task Points. An imported Task is told apart by its Evaluation's `legacy_migration` source; it cannot be reopened, only deleted for good.
_Avoid_: Migration, backfill, opening balance

**Sanction**:
A deferred BC/Moderator action that may reduce a Member’s Personal Score and must include a visible explanation.

## Calendar

**Event**:
A future or past OSUBB activity owned by one Group. Creating it notifies its Group Audience once, unless its Announcement is published with it and speaks for it (ruling R39). An Event of the Organization Group created by a Member below BCE is a Cerere de aprobare until BC or the Moderator approve it; that notice, and its Announcement if asked for, go out at the approval (ruling R49). It has a start and usually an end, and may be **Toată ziua**: it then runs from midnight on its first day to midnight after its last, Romania's time, and shows no time anywhere (ruling R63). An Event over several days is one bar across them in the month grid and is listed once, under its first day.

**Event Scope**:
The Group that owns an Event. An organization-wide Event belongs to the Organization Group.

**Relevant Event**:
An Event of a Group whose Group Audience includes the Member, which includes every Event of the Organization Group.

**Other OSUBB Event**:
A visible Event of a Group the Member does not belong to, presented separately until the Member answers “Vin”.

**RSVP**:
A Member’s “Vin” or “Nu vin” response to an Event. A Member reads their own; every answer on an Event (**Cine participă**) is read by the Event’s managers and by every BCE, BC member and the Moderator on every Event they can read (ruling R61). Reading the answers grants nothing else: editing and cancelling stay with the managers. An RSVP is an intention, never proof that the Member came: that is Presence.
_Avoid_: Attendance (the code's old name for the RSVP list, kept there and nowhere else)

**Capacity**:
Informational attendance guidance for an Event. It does not reject an RSVP or create a waitlist.

**Presence** (Prezență):
A Member's recorded presence at an Event: they give the Presence Code its managers are showing, and are then asked to send the Event's Form (ruling R67, 2026-11-16). Giving the code alone records their Presence, and nothing takes it back for want of the Form: the Form is expected but never required, and only with it come the points. It stays open to them until the end of the day after the Event, and the Event's managers may open it again: that gives everyone who gave the code and has not yet sent it one more day and tells them so, may be repeated, and never brings the code back. They may also take any one Member off the list, whatever that Member's state, which deletes that Member's completed Task and its points where there is one; their answers to the Form stay, and they cannot give the code again at that Event. Whoever adds Presence to an Event chooses a Form made for separate instances and may set one Difficulty and one Rating for everyone. With them, each Member who sends the Form receives at once a completed Task of the Event's Group, evaluated with those values; without them Presence is recorded and nobody receives a Task. Only those who may add a completed Task in the Event's Group set them, and on an Event that is a Cerere de aprobare they are approved with it. A Member who could not receive such a Task from whoever set the points (a BC member, the Moderator, that person themselves, or a Manager or Responsible of the Group when a Group Responsible set them) is still recorded as present, without points, and is told which of these rules applied. Once the first Member has given the code the Event's Form is fixed: it is neither swapped nor taken off, though its managers may stop Presence early. The Difficulty and Rating may still be changed, added or taken off, with a reason, by whoever may set them; the change corrects, gives or removes the completed Task of everyone already present, so everyone at one Event keeps the same points. Where the Form has already closed, the same step may open it again for those who still owe it. Deleting the Event afterwards takes nothing back. Who was present is read by those who read the Event's RSVPs: its managers, and every BCE, BC member and the Moderator on every Event they can read; a Member sees their own Presence, its points and their own Response, which they may reread but never change.
_Avoid_: Attendance (the code's old name for the RSVP list), check-in, RSVP (an intention, not presence), participation

**Presence Code** (Cod de prezență):
What an Event's managers show so that Members can prove they are in the room: a QR with a short number beneath it, both replaced every few moments, so a photograph sent to someone elsewhere is worth nothing (ruling R67). A Member scans the QR with their camera, or opens the Event in the application and types the number; either way only the code on show at that moment is accepted. It cannot be printed: it exists only on the screen of a manager who is showing it, and it can be shown only around the Event, from one hour before its start until two hours after its end, never for a cancelled Event or one that is still a Cerere de aprobare. An Event with no end counts as ending at midnight after the day it starts, and one that is Toată ziua at midnight after its last day.
_Avoid_: QR alone (the number is the same code), PIN, token, check-in code

## Communication

**Announcement**:
An OSUBB message posted on behalf of one Group, its Origin, by one of that Group's Managers or Responsibles, with an Announcement Audience, a normal, important, or critical Priority, up to ten Attached Links, an optional Form (ruling R67), a **Termen** (the date by which its readers should act, never in the past when posted; required since ruling R71, 2026-12-14, when every Announcement and Deal that had none was given its publish moment plus seven days), and a Minimum Level: only Members of its Audience at or above it read the Announcement or are notified of it (everyone by default). An Announcement of the Organization Group may be posted by anyone holding a Group Role; once posted, its author, every BCE member, BC and the Moderator edit it, and its author, BC and the Moderator delete it, nobody else (ruling R48, #1042; ruling R68 part 2, #1268). Only BCE, BC and the Moderator pin it or any other organisation-wide Announcement (ruling R50, 2026-10-13, widened by R68). An Announcement of the Organization Group, or one with the organisation Audience, posted by a Member below BCE is a Cerere de aprobare until BC or the Moderator approve it (ruling R49). Creating an Event may publish its Announcement in the same step, with the Event's Group, Audience and Minimum Level and Termen = the Event's start, except an all-day Event's, which is its end, the midnight after its last day (rulings R63, R71). That Announcement follows its Event (#1150, decided 2026-11-05): an edit of the Event moves its Group, Audience, Minimum Level and Termen with it, and rewrites its title and text while they are still the ones the Event wrote, never words its author changed; cancelling the Event puts „Anulat: ” before its title; deleting the Event deletes it.
_Avoid_: Post, news item, broadcast when the Audience is local

**Cerere de aprobare** (Approval Request):
An OSUBB-wide Announcement or Event — one on the Organization Group, or an Announcement with the organisation Audience — posted by a Member below BCE (below BC until ruling R68 part 2, 2026-12-12), waiting for a BC member or the Moderator to approve it or reject it with a reason (ruling R49, 2026-10-11). Until approved it is read only by its author, BC and the Moderator, counts in no badge, takes no RSVP and notifies nobody; BC decides it from the item's own form, where they may correct it first — it stays its author's, published under their name, and the author is told of the decision. An author's later edit of a decided OSUBB-wide item asks again. BCE, BC and the Moderator publish directly, and their edits keep an item published; deciding other people's requests stays BC's and the Moderator's. A Deal is never one.
_Avoid_: Moderation queue, draft, pending post

**Deal** (OSUBB Deal):
An Announcement of kind deal: an offer, discount or access that a company gives OSUBB members, posted by the OSUBB Deals team from the Organization Group to every active Member, Recruți included, with Titlu, Descriere, a Termen (required, ruling R71), up to ten Attached Links and an optional Deal Code (ruling R45, 2026-10-07). It is never critical or pinned. It lives on the OSUBB Deals tab of Anunțuri, never among the Announcements, and after its Termen only its team still sees it.
_Avoid_: Offer, promo, partnership post

**Deal Code**:
The discount or access code a Deal may carry, hidden on the card until the Member taps it. Revealing it is remembered for that Member on every device, and the Deal's team sees how many Members have revealed it.
_Avoid_: Voucher, coupon

**Announcement Audience**:
Whether an Announcement reaches only the Group Audience of its Origin or every active Member of OSUBB. A Group may speak to the whole organization without ceasing to be the Origin.
_Avoid_: Scope, visibility, org-wide flag

**Notification**:
A personal in-app alert delivered to one intended Member. It is about one thing, its subject — a Task, an Event, an Announcement, a Completed-work Request, an Application, a Promotion Candidate or a Retention Signal's Member — or about nothing but itself (a Role or Group change). It becomes read when its Member opens it: in Notificări, from a push or an Email Digest link, or by opening or acting on its subject (opening the Task, deciding the Application, RSVPing to the Event…), which reads every unread Notification of theirs about that subject and never anyone else's. BCE, BC and the Moderator may also mark all of theirs read at once (ruling R37, 2026-10-05, amending R16), and choose their Grupuri preferate: a Group they unticked sends them none (ruling R43).

**Reminder**:
A Notification sent at 09:00 Bucharest time ahead of a date (ruling R53, 2026-10-14): a Task's Executor three days and one day before its deadline (only the day before with less than three days left; none once the Task is handed in for review); everyone going to an Event the day before it starts; everyone who gave an Event's Presence Code and has not yet sent its Form, on the morning of the last day they can (ruling R67); everyone an Announcement or a Deal reached the day before its Termen, never its author and never for an Event's own Announcement. Someone who acts after 09:00 on the day before gets none.
_Avoid_: Alert, nudge, deadline notification when the reminder is meant

**Grupuri preferate** (Preferred Groups):
The Groups a BCE, BC member or the Moderator chose to follow, from a Group tree in Profil (ruling R43, 2026-10-07). Every Group is preferred until they untick it, and so is every Group created later; unticking a Group unticks its subgroups, and a subgroup can be unticked on its own. Organizația OSUBB, the Adunarea Generală and Biroul de Conducere (the Groups set in Setări) are always preferred. An unpreferred Group sends them no Notification and no push, the Anunțuri badge ignores it, its Applications and Completed-work Requests do not notify them, and Taskuri, Calendar, Anunțuri, Resurse and Clasament open without it, behind a "Doar grupurile preferate · Arată tot" chip that shows everything for that visit. It never silences their own work (a Task they created or execute, an Event they answered Particip to, their role changes and requests), a Group where they hold a position or one above it, critical and organization-wide Announcements, or Promotion Candidates and Retention Signals. It is a notification and default-view preference only: what they may see and decide is unchanged. Below level 5 it does not exist.
_Avoid_: Favourite Groups, subscriptions, muted Groups when the preference is meant

**Email Digest**:
An optional daily email to one Member listing the Notifications they have not read, sent only on a day when there is something unread, each Notification at most once. The Member turns it on and off in Profil.
_Avoid_: Newsletter, email notification

**Fan-out**:
Turning one organization event into targeted Notifications for its intended recipients. An edit fans out too (ruling R53, 2026-10-14): every content change of an Announcement or an Event reaches the same people, never the one who made it, and a label alone (a pin, a Campaign) reaches nobody. Whoever already knows the item — holds a notice about it, opened the Announcement, answered the Event — hears that it changed; whoever does not hears that it is new. Who a Group's notices reach is the Group Audience rule alone (rulings R32, R42, R43); no Role is muted by kind.
_Avoid_: Suppression (retired with its table in #1181; no Fan-out ever applied it)

## Forms and Resources

**Form** (Formular):
A set of questions written in Administrare, under Formulare, that Members answer inside the application, each response under the Member's own name (ruling R67, 2026-11-16). A Form serves any purpose: feedback on an Event, a sign-up, a survey. Its questions are open (a short or a long text, read one by one) or closed (one option, several options, or a 1 to 5 scale, which the application counts), and any of them may be required. A Form belongs to one Group, as a Resource does (ruling R69, 2026-12-12): that Group's Group Managers and Group Responsibles write it, and so do those of the Groups above it; BC and the Moderator write every Form. A Form for the whole organization belongs to the Organization Group, where only BC and the Moderator write, and may be placed on any item. Any other Form is placed only on Events, Resources and Announcements of its own Group and of the Groups below it, and an item carrying it cannot move to a Group outside that reach until the Form is taken off, and nobody writes one from those items: whoever creates an Event, a Resource or an Announcement, whatever their Role, only chooses a Form from the list. Its author decides, when creating it, whether every placement gets its own Form Instance or the Form keeps a single instance wherever it is placed; the choice may still change until the Form is first placed or answered (a copy made with Duplică included), and never after. Its Group may change in the same window, to another Group its writer writes in; after that a copy made with Duplică goes into any Group the copier writes in, and the Form keeps its own answers (R69). When its Group is deleted for good, a Form moves with every Response to the nearest Group above it that remains, the Organization Group for a top-level Group; deleting a Group never deletes a Response. A Form also has a Minimum Level: only Members at or above it see the Form in Formulare and may place it, while who answers follows the item it is placed on, and so does who reads the answers: should a Form above a manager's Level be placed on an item they manage, they still open it there and read the Responses given on it. Members answer an instance, never the Form itself. Once any instance has a Response the Form's questions are locked: only wording may still change, so every instance of a Form asks the same things, and a question or option reworded after it was first answered is marked in the results, which keep its earlier wording and the date it changed; to ask something different its writers duplicate the Form and edit the copy. Its writers may archive a Form, which puts it in Formulare's archive with its Responses: it leaves the lists it is chosen from, none of its instances takes an answer, and only its writers read its Responses, until it is brought back from the archive with everything as it was (2026-12-04); only a Form with no Responses is deleted for good. Wherever a Form's Responses are kept from everyone else, its writers read them, BC and the Moderator for every Form (R69). Distinct from an external form reached through an Attached Link, such as a Group's application form or the adherence form.
_Avoid_: Formular de feedback, survey, questionnaire, Google Form; Attached Link or "form link" for a Form

**Form Instance** (Loc):
One use of a Form, with its own Form Responses kept apart from every other instance, so one Form serves Resurse Umane and Imagine & PR without either reading the other's answers. A Form made for separate instances gets a new one each time it is added to an Event, a Resource or an Announcement, named by the application after the item it sits on; whoever reads that item may answer, and its Responses are read by that item's managers, BC and the Moderator. Nothing of one instance reaches another's managers: no total, average or count across a Form's instances and no other item's name; only the Form's writers read every instance of it, BC and the Moderator for every Form (R69). A Form made as a single instance has one wherever it is placed, so that a Resource and the Announcement about it gather one set of answers; it carries the Form's own title, only the Form's writers read its Responses, since they may arrive through items of several Groups, and it is never offered for an Event, where each Event needs answers of its own. Whoever manages a Resource or an Announcement may stop its instance taking new answers and let it take them again. Deleting the item a separate instance sits on, or taking the Form off it, closes the instance: nobody answers it any more, and its Responses stay in Formulare for the Form's writers alone, and only BC and the Moderator may then delete them for good. In the application's Romanian an instance is a **loc** (plural **locuri**): a Form is „pus în 4 locuri”, and one instance is shown by the name of its item. The two kinds are labelled **Răspunsuri separate pe fiecare loc** and **Un singur set de răspunsuri · doar BC** on a Form of the Organization Group, **Un singur set de răspunsuri · doar conducerea grupului** on any other (R69).
_Avoid_: Instanță in Romanian copy (it reads as a court), interface, singleton, template, copy, Form version

**Form Response** (Răspuns):
A Member's answers to one Form Instance, under their own name. A Member answers an instance once, and a sent Response is final: it is never changed or sent again. It records, without asking, who answered, the Role they held at that moment and when it was sent; a Response to a single-instance Form also records the Groups they belonged to directly then, never those above them, since nothing else tells its answers apart by Group (a Member in several counts once in each), and the Resource or Announcement it was opened from. Nothing else about the Member is copied: their name opens the Member Card. Whoever reads a loc's Responses on Răspunsuri may download them as an Excel file (.xlsx), a one-time copy as they stand then: that loc, or every loc of the Form for those who read them all, with a Răspunsuri, an Întrebări and a Grafice tab; the email and the phone go in only when someone who already reads contact details ticks them (ruling R70, 2026-12-14). The copy is outside the application: nothing deletes it when a Response, a Form or an account is deleted.
_Avoid_: Submission (a Task term), entry, feedback; "export to Google Sheets" for the download (the file is an .xlsx; no Google Sheet is created)

**Resource** (Resursă):
A lasting item on the Resurse page that a Group offers its people: a title, an optional short description and exactly one thing to open, an external address or a Form (ruling R67, 2026-11-16). It belongs to one Group; that Group's Managers and Responsibles add, edit and delete it, for the Group and the Groups below it, and BC and the Moderator everywhere. It is read by the members of its Group and of the Groups below it, at or above the Resource's Minimum Level, which starts at the Group's own; it has no audience setting and is never a Cerere de aprobare, so a Resource for everyone is one on the Organization Group, where only BC and the Moderator write. Adding one notifies nobody: whoever wants attention for it posts an Announcement. Every BCE member, like BC and the Moderator, also reads the Resources of every Group they can see, a Private Group they are not in excepted, and for the three of them Resurse opens on their Grupuri preferate.
_Avoid_: Document, file, material, link (that is the Attached Link)

## Governance

**Portofoliu Interne**:
The Administrare page where BC or the Moderator runs Role Evaluations and keeps their settings: the Eligibility Floor, each kind's top share, the Membership Cutoff Date, the Points Start Date, the Promotion Thresholds in force, the Promotion Candidates, the Retention Signals and the history of runs and changes. It has four views: Voluntar Activ and Adunarea Generală, each with Rulează o evaluare (the period, the kind's share and the name, then the Simulation), its own Candidați la promovare (Voluntar Activ only), Semnale de retenție and Istoricul evaluărilor; Mesaj, where BC writes the Adherence Message (ruling R66); and Setări, with every setting and Istoricul modificărilor. The Eligibility Floor and the Membership Cutoff Date are edited only in Setări. It replaced Evaluări de rol (ruling R58, 2026-10-18); the old addresses and the Notifications that link to them land on it.
_Avoid_: Evaluări de rol, Perioade, the Interne page

**Role Evaluation**:
A run BC or the Moderator performs from Portofoliu Interne over an Evaluation Period chosen at that moment, of one kind: Voluntar Activ or Adunarea Generală. The Voluntar Activ kind ranks every active Member below BCE, Recruți included; the Adunarea Generală kind ranks the very same pool (ruling R58, amended 2026-10-24) but judges only the Voluntar cu Drept de Vot holders and lists no Promotion Candidate. A run ranks the Task Points of the Task Evaluations in its period among the Members at or above the Eligibility Floor, and measures its Promotion Candidates and Retention Signals against the Promotion Threshold it computes from that ranking, never against the one in force before, which the record keeps beside it. It hands the computed threshold over as the one in force (a run that ranks nobody has none and hands nothing over). It takes the Floor and, for the Voluntar Activ kind, the Membership Cutoff Date in force, which BC edits in Setări, and the kind's top share, which its form prefills from the settings; it records the values it used, and makes the share it used the one in force, an audited change naming the run; the Floor and the cutoff it used stay on its own record and are never written back, since Setări alone holds them. A run changes nobody's Role. A Simulation shows what a run would produce; only a finalised run is a Role Evaluation. Nothing ranks live between runs, though a Voluntar who reaches the threshold in force is listed as a Promotion Candidate at once (#983) and a voter whose Universitate leaves UBB raises a Retention Signal at once. BC or the Moderator may download a finished Role Evaluation, never a Simulation, as an Excel file (.xlsx), a one-time copy as it stands then: the values it ran with, its ranking (an Adunarea Generală run's lists the voters alone, each ranked voter with their place in the whole ranking), its Promotion Candidates and Retention Signals with what was decided since, and a chart of how the points spread; the email and the phone go in only when ticked (ruling R72, 2026-12-15). The copy is outside the application.
_Avoid_: Evaluation alone (that is a Task's review), opening or closing a Period, live ranking, Promotion Rule, tenure, vechime

**Evaluation Period**:
The date range, from one day to another, that BC chooses for one Role Evaluation, typically from one AGO to the next. It is a parameter of that run: it is never opened, closed, or current.
_Avoid_: Season, scoring window, semester when the ranking window is meant, open Period

**Simulation** (Simulare):
A Role Evaluation computed with chosen values and shown on Portofoliu Interne without being recorded: no history row, no Promotion Candidate, no Retention Signal, no Notification, no change to any setting. BC may simulate as often as it likes before finalising; a Simulation uses the Eligibility Floor and, for the Voluntar Activ kind, the Membership Cutoff Date in force, and finalising records the run with exactly the values the Simulation showed. If Setări changes after a Simulation (the Floor, that cutoff, or the kind's share in force), the page no longer lets it be finalised and asks BC to simulate again; a share typed in the form that differs from Setări is BC's choice and does not count. The server records the values a run carries and writes back only the share.
_Avoid_: Dry run, draft evaluation, preview run

**Eligibility Floor** (Prag minim):
The Task Points a Member must have earned in the Evaluation Period to be ranked by a Role Evaluation at all; one value of at least 1, shared by both kinds. A Member below it is not ranked and does not shape the percentile. BC sets it in Setări on Portofoliu Interne, not in the run's form: every Simulation and run uses the value in force, and until it is set none can start.
_Avoid_: Prag alone, minimum threshold when the Promotion Threshold is meant, participation threshold

**Membership Cutoff Date** (Data limită de intrare):
The calendar day by which a Voluntar must have joined OSUBB to become a Promotion Candidate, at a Voluntar Activ Role Evaluation or between runs. BC sets it in Setări on Portofoliu Interne, not in the run's form, at any time, so the door is open before the first run; each Voluntar Activ Simulation and run uses the date in force, and each run records the date it used. Until it is set nobody is listed between runs and a Voluntar Activ run or Simulation cannot start. A Member who joined after it is still ranked; they only cannot be listed. The Adunarea Generală kind has no cutoff.
_Avoid_: Tenure, vechime, required months, seniority

**Promotion Candidate**:
A Voluntar who joined on or before the Membership Cutoff Date and whose Task Points reach the Voluntar Activ Promotion Threshold: at a Role Evaluation, measured against the threshold that run computes, or between runs the moment their Task Points reach the threshold in force, counted from the later of the day after the last Voluntar Activ Role Evaluation and the Points Start Date (2026-10-02, #983; ruling 17 of R58). They join the candidates list at once and BC and Moderator receive one Notification per Member per listing; they are never promoted automatically, only by BC in the Role panel. A Member listed between runs leaves the list again when they stop qualifying (a reversal, a raised threshold, a later cutoff date), and a rejection made between runs holds until the next Voluntar Activ Role Evaluation. Recrut to Voluntar is BC's hand too: nothing promotes anyone by the calendar. Distinct from a Candidate, who waits in a Task's Candidate Queue.
_Avoid_: Candidate alone, eligible, auto-promoted

**Promotion Threshold** (Prag de promovare, Prag Adunarea Generală):
A Task Points value kept per Role Evaluation kind: the Voluntar Activ threshold and the Adunarea Generală threshold. A kind has none until one exists: its first finalised run may hand over its own line, so BC need not enter one by hand first (that run's record then keeps no line from before, and its `threshold_used` is null). BC may enter or edit either at any time, every edit audited. Each Role Evaluation computes a new one, the Task Points of the last Member inside its kind's top share of the Members it ranked (x %, 35 by default, for the Voluntar Activ kind; y %, 25 by default, for the Adunarea Generală kind; BC edits both shares, 1–100 %, every change audited), which is in force until that kind's next Role Evaluation unless BC edits it. It is never below the Eligibility Floor. Portofoliu Interne also calls it the **line** (linia): the history of runs has **Linia înainte** (the line in force before the run) and **Linia calculată** (the one the run computed, none when nobody reached the Eligibility Floor), and the ranking sheet has an **Atinge linia** column, which marks whoever is ranked and at or above the computed line.
_Avoid_: Cutoff, minimum points, prag alone

**Procent** (the kind's top share):
The share of the Members a Role Evaluation ranks that decides its line: x % (35 by default) for the Voluntar Activ kind and y % (25 by default) for the Adunarea Generală kind, each BC-editable from 1 to 100 % in Setări, where the two read Procent Voluntar Activ and Procent Adunarea Generală. Every run records the Procent it used, and a finalised run's becomes the one in force.
_Avoid_: Top 25%, quorum, threshold when the share is meant

**Retention Signal**:
The notice BC receives about a Voluntar Activ (Voluntar Activ kind) or a Voluntar cu Drept de Vot (Adunarea Generală kind) who no longer meets what their Role requires: ranked below the Promotion Threshold the run computed, left unranked below the Eligibility Floor, or, for a voter, no longer a UBB student, which raises the signal the moment their Universitate changes. The page words the three reasons _sub pragul de promovare_ (_sub pragul Adunării Generale_ for the Adunarea Generală kind), _sub pragul minim_ and _nu mai este student UBB_. A Signal is a stored record, not a live ranking: points-based Signals come only from a finalised run, and the only live one is the Universitate one. It stays open until BC changes the Member's Role, the fact reverses (Universitate back to UBB) or the next run of its kind supersedes it. BC, the Moderator and any BCE member who is a Group Responsible of the Adunarea Generală are notified once per Signal, and the Notification opens the Member's Tracker membru page. BC decides each withdrawal by hand; nobody loses a Role automatically.
_Avoid_: Demotion, auto-demotion, downgrade

**AG Eligibility**:
The qualification a Voluntar Activ whose Universitate is Universitatea Babeș-Bolyai holds: the only two conditions for a seat in the Adunarea Generală. The Adherence Message brings the adherence form to every active Member who holds it (ruling R66; the promotion Notification no longer carries it); only BC's confirmation of the form grants Drept de Vot and, through Automatic Membership, a seat in the Adunarea Generală, and the application refuses that grant to anyone who is not a UBB student. No threshold leads to Drept de Vot; the Adunarea Generală Promotion Threshold only measures who keeps it.
_Avoid_: Drept de Vot threshold

**Adherence Message** (Mesajul pentru Voluntarii Activi):
The one message BC or the Moderator writes on Portofoliu Interne, under Mesaj, for every active Voluntar Activ whose Universitate is Universitatea Babeș-Bolyai, now and as Members come to hold AG Eligibility (ruling R66, 2026-11-10): a heading, a Formatted Text body and, optionally, a link with the words on its button, which is how the adherence form reaches them. It opens over the app as a window that nothing closes but **Am citit**; once answered it stays on the Member's Profil, under their Role, while they still hold AG Eligibility and the message exists. BC chooses at each save whether readers are asked again (**Salvează și arată din nou**) or not (**Salvează**, a correction); turning it off (**Oprește mesajul**) shows it to nobody and keeps the link. BC sees how many answered the version in force, never who. It is neither an Announcement nor a Notification: it has no Group, no Audience and no Fan-out.
_Avoid_: Pop-up announcement, banner, notification when the message is meant

**Vote Retention Threshold**:
The top share (y %, 25 by default, BC-editable from 1 to 100 %) of the Members an Adunarea Generală Role Evaluation ranks, the same pool as a Voluntar Activ one (every active Member below BCE at or above the Eligibility Floor, amended 2026-10-24), that a Voluntar cu Drept de Vot must reach to keep the Role. BC decides each withdrawal by hand after that Role Evaluation; nobody is removed automatically.
_Avoid_: Quorum, Top 25%

## Access

**Invite-only Access**:
The rule that only a person provisioned by OSUBB leadership becomes a Member of the application.

**Magic Link**:
The passwordless email link used by a provisioned Member to sign in. The same email carries a six-digit Sign-in Code that completes the same sign-in where the link cannot reach the app, such as the installed app on iPhone or a second device.
_Avoid_: OTP in user-facing copy; password

**Invitation**:
The account BC creates for a Member by email, before their first sign-in; its email carries a Magic Link and a Sign-in Code. Until it is first used, its email can be re-sent — by BC from Administrare, or by the Member from the login page.
_Avoid_: sign-up, registration

**Member Deletion** (Ștergere definitivă):
BC or the Moderator removing a Member with no history from the application for good, sign-in included, so that nothing about them survives, not even a record that they were deleted (ruling R59, 2026-10-20). A Member has history once their name stands on anything beyond their own account: a Task, an Assignment, a Candidature, Task Points, an Evaluation, a Completed-work Request, an Event or an RSVP, a Form Response, an Announcement, a Campaign, an Application, a Group Manager or Group Responsible position, the OSUBB Deals team, a Promotion Candidate or Retention Signal, or any decision they made. Such a Member is deactivated instead. Their ordinary Group memberships, Notifications, devices, preferences and Role history go with them. Nobody deletes themselves, the last active BC member or the last active Moderator.
_Avoid_: Removing (from a Group), deactivation, erasure (deleting a Member with history, a later design)

**Provisioning**:
Creating the organization membership information associated with an invited person, including their initial Department by Appointment.

**Organization Claims**:
The signed membership facts attached to a session, including Role, Level, and the Groups the Member belongs to.

**Capability**:
A named product action available at or above an organizational Level, without replacing Group Role authority.

**Privacy Notice**:
The versioned statement of what OSUBB does with a Member's personal data, who processes it and what rights the Member has; the current version is shown in the application and approved by BC.
_Avoid_: GDPR page, terms, consent form, cookie policy

**Privacy Acknowledgement**:
A Member's one-time confirmation that they have read a given version of the Privacy Notice, recorded with the time; BC and Moderator can see who has acknowledged the current version. It is a record of information given, not a consent.
_Avoid_: GDPR approval, acceptance, agreement

**Release**:
The deliberate, human-approved act of carrying `main` into the production environment. Distinct from Promotion, which is a Member moving up a Role.
_Avoid_: Promote to production, deploy (in the sense of production), push to prod

**Release Note** (Noutate):
A short note about one change Members would notice, written with the change itself and reaching Members with the Release that carries it (ruling R73, 2026-12-16): a title, one or two plain sentences and, optionally, a **Vezi** link to a screen of the app. Each note names a Minimum Role (Rol minim) and reaches every Member at or above it; a change anyone may use through a Group position is written for every Role, since any Member may hold one. After a Release a Member sees, once, every note they have not yet seen that their Role reaches, together in one **Ce e nou** window grouped by Release date; closing it in any way counts as seen, and the notes stay readable under **Noutăți** in Profil. A Member new to the app sees none until the next Release, and a change of Role brings back no older note.
_Avoid_: Changelog, patch notes, update announcement, pop-up; Announcement or Notification when a Release Note is meant

## Term → identifier

Where a term above is not spelled the same way in the schema. Use the Term in prose and Romanian copy; use the identifier in code, migrations, issues, and tests. Read from `supabase/migrations/0001_core_schema.sql` unless noted otherwise.

**`activ` as a Role vs. `activ` as a Status**:
Two different columns share this identifier. `profiles.role = 'activ'` is the Role Voluntar Activ (`member_role` enum, level 2); `profiles.status = 'activ'` is the Membership Status active (`member_status` enum). A row can be `role = 'activ', status = 'inactiv'` — a Membru Activ who is not currently active — so never assume one from the other.

**`profiles` rows are Members**:
`public.profiles` is the Member table; there is no separate `members` table. Every `member_id` column elsewhere is a foreign key to `profiles (id)`, not to an identity table of its own — see `points_ledger.member_id`, `notifications.member_id`, `group_members.member_id`, and the rest.

**`noti_kind` ↔ Notification kind**:
The enum distinguishing what a Notification is about: `announce`, `deadline`, `event`, `task`, or `system`.

**`roles.id` → Role display name**:
`recrut` → Recrut · `voluntar` → Voluntar · `activ` → Voluntar Activ · `vot` → Voluntar cu Drept de Vot · `bce` → BCE · `bc` → BC · `moderator` → Moderator.

**Group → `groups`; Group Role → `group_members.group_role`**:
`group_members.group_role` spells the three Group Roles as `manager` → Group Manager, `responsible` → Group Responsible, and `member` → ordinary membership. `groups.category` is the Group Category (Department, Project, Team, or the one Organization root); `groups.path` is the root-first ancestor chain, ending in the row's own id. The Wave 1 backfill keys (`legacy_dept_id` / `legacy_team_id` / `legacy_project_id`) were dropped in Wave 3 (#591); a Group is identified by its id, and sibling names are unique across every Group. The `departments`/`teams`/`projects` tables themselves, and their roster tables, were dropped in #590 — there is no legacy row left for a Group to mirror.

**Organization Group → `groups.is_organization`**:
Exactly one active root Group carries this marker. Its Automatic Membership and Minimum Level zero make every active Member part of its audience. Calendar commands use the marker, never the Group's name or category: any holder of a Group Role may create its Events, while only the creator or BC/Moderator may edit or cancel them.

**Application → `group_applications`**:
A pending request to join a Group, resolved through `apply_to_group`, `withdraw_group_application`, and `decide_group_application`. Acceptance uses the shared Appointment core.

**Role and Membership Status History → `role_history`**:
An audit row for each organizational Role or Membership Status change, with the actor and optional reason. Historical rank names are retained even when a rank is retired; new Role commands accept only the seven live ranks.

**Group settings → `groups` columns**:
Minimum Level → `groups.min_level` · Application Level → `groups.application_level` · Shared Work Visibility → `groups.shared_work_visibility` · Automatic Membership → `groups.automatic_membership` · the Group Manager's display name → `groups.manager_title` · the Group Responsible position's display name → `groups.responsible_title` · the two Department Cup settings → `groups.competes_in_cup` and `groups.counts_toward_parent_cup`. The Group structure and settings commands own these writes; the browser never updates the table directly.

**Adherence Message → `adherence_message`, `adherence_message_reads`**:
One row (`id = 1`) holds the heading, the body, the link and `version`, which moves only when BC asks everyone again (and with a first message); no message is `title` and `body` null. `adherence_message_reads` keeps, per Member, the latest `version` they answered: answered means at least the current one. A Member reads the message only through `my_adherence_message()`, never the table.

**Release Note → `app/release-notes/`, `release_note_reads`**:
Each note is a file in the repository, not a database row. `release_note_reads` keeps, per Member, the moment on `main` of the newest note they have seen (`seen_through`): seen means every note that reached `main` up to then, whatever its Minimum Role.

**Grupuri preferate → `member_group_unselected`**:
The table stores the Groups a Member **unticked**, one row each, so no row means preferred. It is written only by `public.set_unselected_groups` and read through `private.group_muted_for(group, member)`, which ignores a row below live level 5, on a locked Group, or where the Member holds a position on the Group's path. `public.my_group_preferences()` is the app's read.

**`group_ids` claim**:
The organization claim listing the Groups a Member explicitly belongs to, via `group_members` rows only, memberships of archived Groups included — Automatic Membership is derived from Role and Minimum Level and is never in the token. It is the only roster claim: the `dept_ids`/`team_ids` claims were removed in #591.

**Work ownership → `group_id`**:
`tasks.group_id`, `events.group_id`, `campaigns.group_id`, `completed_work_requests.group_id`, `announcements.group_id` and `resources.group_id` name one owning Group. Organization-wide Events use the Organization Group marker; an organization-wide Task or Announcement Audience opens visibility beyond its owning Group without changing its Origin.

**Form → `forms`, `form_questions`, `form_question_options`, `form_wording_changes`**:
Written only by `create_form`, `update_form`, `duplicate_form`, `archive_form`, `unarchive_form` and `delete_form` (#1232), by whoever writes in the Form's Group, `forms.group_id`: `private.can_manage_group_work` on it (R69; live level ≥ 6 before). The kind is `forms.instance_mode`: `separate` → Răspunsuri separate pe fiecare loc, `single` → Un singur set de răspunsuri · doar BC on a Form of the Organization Group (`groups.is_organization`), · doar conducerea grupului on any other, set by `create_form` and changed only by `update_form` while the Form has no Response and nothing carries it (otherwise `form_kind_locked`, 2026-12-04). Its Minimum Level is `forms.min_level`; archived is `forms.archived_at`, which alone decides: an archived Form's instances take no answer (`send_form_response` PT409 `form_archived`) and `private.form_instance_reader_ids` leaves them out, so only the Form's writers read their Responses (R69); `form_instance_list.form_archived_at` keeps them apart in Răspunsuri (2026-12-04). The question types are `form_questions.type`: `short_text` → Răspuns scurt, `long_text` → Paragraf, `single_choice` → O singură variantă, `multiple_choice` → Mai multe variante, `scale` → Scală 1–5 (its end labels `scale_min_label`, `scale_max_label`); Obligatoriu is `form_questions.required`, and an option is a `form_question_options` row. The lock is `private.form_has_responses(form_id)`, read live: any Response on any instance. A question's text, a scale's end label or an option's label changed after the lock keeps its earlier words and date in `form_wording_changes` (`field` = `text`, `scale_min_label`, `scale_max_label` or `label`).

**Form Instance (loc) → `form_instances`**:
`group_id` and `label` name the Group and the item a separate instance was placed for; a `single` Form's one instance has neither and is created with the Form. `closed_at`/`closed_by` mark an instance closed for good; `answers_stopped_at` is a manager's pause, set and cleared by `stop_form_answers` and `resume_form_answers` (a single instance's by BC and the Moderator alone, #1233). An item that carries an instance does so through a foreign key to `form_instances`, which `private.form_in_use` finds in the catalog. `delete_form_instance_responses` (live level ≥ 6, a closed instance only) deletes an instance with its Responses for good.

**Placing a Form on an Announcement → `announcements.form_id`, `announcements.form_instance_id`**:
The writer sets only `form_id`, through the Announcement's own insert and update (#1233); the trigger `private.place_announcement_form` derives `form_instance_id` from it — a new instance named after the Announcement for a `separate` Form, kept in step with its title and Group while open, or the Form's one instance for a `single` Form — and closes a separate instance when the Form is swapped or taken off; `private.close_announcement_form` closes it when the Announcement is deleted. Who manages an Announcement is `private.can_manage_announcement(group_id, kind, created_by)`, the rule of its update and delete policies. A Deal carries no Form (`form_not_allowed_for_deal`).

**Form Response (Răspuns) → `form_responses`, `form_answers`**:
One `form_responses` row per Member and instance (`member_id`, `role_at`, `groups_at` for a single instance, `via_announcement_id` or `via_resource_id` with `via_label` for the item it came through, `sent_at`); its answers are `form_answers` rows, one per answered question and one per chosen option of a Mai multe variante question, each a `text`, an `option_id` or a `scale`. Sent only by `send_form_response(instance, answers, via_kind, via_id)` (#1233; `via_kind` is `announcement` or `resource`, #1237). Who reads them is `form_responses_read`: live level ≥ 6 every one, a Member their own, and the managers of an open separate instance's Announcement or Resource that instance's, through `private.form_instance_reader_ids()`. The Formulare and Răspunsuri pages read `form_instance_list(group, form)`, `form_instance_view(instance)` (the Form, its questions and the caller's own Response) and `form_instance_results(instance)` (the counts per closed question and, for a single instance, per item and per Group). The download (R70) reads `form_responses_export(form, instance)`: one loc for whoever `form_instance_view` gives `can_read_responses`, or every loc of the Form for its writers and live level ≥ 6.

**Resource (Resursă) → `resources`**:
One row per Resource (#1237): `group_id`, `title`, `description` (optional, at most 600 characters), exactly one of `url` (http or https) and `form_instance_id`, `min_level` (never below the Group's) and `created_by`. Written only by `create_resource`, `update_resource` (the whole row, its Group included) and `delete_resource`, under `private.can_manage_group_work(group)` — a Manager or Responsible on the Group's path, BC or the Moderator, so on the Organization Group only BC and the Moderator; every refusal is `42501 resource_manage_forbidden`, and a Resource the caller does not read is `PT404 resource_not_found`. Who reads it is `resources_read`: a live Member at or above `min_level` whose Group the Resource's is among `private.resource_reader_group_ids()` — the Groups they can see where they are in the Group Audience or hold a Manager or Responsible position on the path, or every Group they can see at live level ≥ 5 (`private.can_read_resource_group`). The Resurse page reads `resource_list(group, preferred)`, which decides authority once per Group and, with `preferred`, leaves out the Resources of a Group the caller unticked in Grupuri preferate (their own excepted).

**Placing a Form on a Resource → `resources.form_instance_id`**:
`create_resource` and `update_resource` take a Form (`p_form_id`) and store only the instance, by #1233's placing rules (`private.place_resource_form`): a new instance named after the Resource for a `separate` Form, kept in step with its title and Group while the same Form stays, or the Form's one instance for a `single` Form. Swapping the Form for an address or another Form closes a separate instance, and so does deleting the Resource (the trigger `private.close_resource_form`). Who manages a Resource is `private.can_manage_resource(group_id, min_level)`; for an open separate instance its managers stop and resume the answers and read the Responses. A single instance's answers are stopped and resumed, and its Responses read, by BC and the Moderator alone; every Member still reads their own Response.

**Presence (Prezență) → `event_presence`, `event_presence_entries`**:
Every identifier says `presence`; `event_attendance` stays the RSVP list. `event_presence` is one row per Event that records Presence (#1239): `form_instance_id` (the Event's own instance of a `separate` Form), `difficulty` and `rating` (both null for no points) with `points_set_by`, `started_at` (the first code given: from then on the Form, the Event's Group and its Campaign are fixed and the Event is deleted, never cancelled — `PT409 event_presence_started`), `stopped_at` and `form_open_until`. Its setup is written by `set_event_presence(event, form, difficulty, rating)` (the Event's managers; a null Form removes it before the first code), by `create_event`'s `p_presence_*` arguments and, for a Cerere de aprobare, by `approve_event(id, difficulty, rating)`, the approver becoming `points_set_by`; `stop_event_presence(event)` stops the code. `event_presence_entries` is one row per Member who gave the code (`code_given_at`, and `form_sent_at` once `send_form_response` took the Event's Form, which only a Member with an entry sends — `PT409 presence_required` — until `form_open_until`). Read by `event_presence_read` (whoever reads the Event) and `event_presence_entries_read` (event_attendance_read's rule: own row, the Event's managers, live level ≥ 5). An entry's `member_id` and `points_set_by` hold an account (R59).

**Presence Code (Cod de prezență) → `presence_code`, `give_presence_code`**:
Six digits from `private.presence_code_at(secret, event, step)`, an HMAC of the Event and the 30-second step under the Event's secret in `private.event_presence_secrets`, which no client role reads. `presence_code(event)` gives the Event's managers the current number and its `expires_at`, from an hour before the start to two hours after the end (`private.presence_code_window`; an Event with no end ends at midnight after its start day, `private.event_presence_end`), else `PT409 presence_not_open`. `give_presence_code(event, code)` takes the current or the previous number from a Member who reads the Event; a wrong one answers HTTP 409 `presence_code_invalid` without raising, so `private.presence_code_misses` keeps the Event, the Member and the time (never the code typed) for one hour — purged by the cron job `osubb-purge-presence-code-misses` — and the eleventh in an hour is `PT409 rate_limited`. A Member taken off the list is refused at that Event with `PT409 presence_removed` (#1240).

**Presence points (the completed Task of a Presence) → `event_presence_entries.task_id`, `no_points_reason`**:
When `send_form_response` takes an Event's Form, the same transaction settles the sender's entry (`private.settle_event_presence`, #1240): with points set and a sender `points_set_by` may award, a completed Task written through `private.create_completed_task_effect` (create_completed_task's core) **as `points_set_by`**, in the Event's Group and Campaign (kept once closed), titled `Prezență: <title>` cut to 240, its `created` row naming the Event (`details.presence_event_id`, which no `task_create` cap counts); its id is `task_id`. Otherwise `no_points_reason`, the first that applies: `no_points_set`, `set_by_you`, `bc_or_moderator`, `not_awardable` (`private.presence_points_outcomes`: `private.is_work_decider`'s rule, an archived Group or its Minimum Level, decided once per Group). `set_event_presence_points(event, difficulty, rating, reason, reopen_form)` changes, adds or takes off the points for everyone whose Form is sent — a standing Evaluation reversed and written again on the same Task, a Task added, or deleted with its points — the caller becoming `points_set_by`, each Member told once with the reason; `preview_event_presence_points(event, difficulty, rating)` gives its confirmation the numbers (`members`, `added`, `changed`, `taken`, `without_points`, `form_closed`, `owed`).

**Opening the Form again → `reopen_presence_form`, `event_presence.form_reopened_at`**:
`reopen_presence_form(event)` (the Event's managers), once `form_open_until` has passed and someone present still owes the Form (`private.presence_form_owed`; else `PT409 presence_form_open` or `presence_form_not_owed`), moves `form_open_until` to the end of the next day, sets `form_reopened_at` and notifies each of them once; `set_event_presence_points`' `p_reopen_form` does the same. The 09:00 Reminder (`private.send_reminders`) is sent on the last day of the first window only.

**Scoate din prezență → `remove_event_presence`, `event_presence_entries.removed_at`, `removed_by`**:
`remove_event_presence(event, member)` (the Event's managers) sets `removed_at` and `removed_by` and deletes the entry's Task with its points through `private.delete_tasks_effect`; the Response stays. The Tracker's delete of a Presence Task marks its entry the same way. A removed entry counts nowhere; `removed_by` holds an account (R59).
