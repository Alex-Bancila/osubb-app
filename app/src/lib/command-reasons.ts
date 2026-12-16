/**
 * One table, every refusal.
 *
 * A command answers a refusal with a snake_case reason as the error message
 * (`docs/backend/conventions.md` §3: `42501 <scope>_forbidden`, `PT400`,
 * `PT404`, `PT409`, and the `23514` row guards). That string is a stable
 * identifier, not copy — it must never reach a member's screen. This is the
 * single place it becomes Romanian (ruling R8, #674), so every screen says the
 * same thing about the same refusal, and the rule a form checks in the browser
 * (`lib/schemas/`) says it in the same words the server would.
 *
 * A handful of reasons are the browser's own, for what only the browser can
 * see — a wall-clock time that does not exist in Romania, a Group that a fresh
 * read no longer offers. They are marked "browser" below and never come back
 * from the server.
 *
 * The copy says what happened and what to do next; it never describes how the
 * rule is implemented. A reason keeps one copy everywhere, so it is worded to
 * fit every command that raises it.
 */
const REASON_COPY = new Map<string, string>([
  /* ---- Legacy Import (spec 2026-10-13): reopen reverses a command Evaluation only ---- */
  [
    'evaluation_not_found',
    'Taskul vine din importul vechiului Task Tracker și nu poate fi redeschis. Îl poți șterge definitiv, cu punctele lui.',
  ],
  /* ---- Security pass L3: the per-Member daily cap on every notifying write ---- */
  ['rate_limited', 'Ai atins limita zilnică. Încearcă mâine.'],
  /* ---- Task copies (spec 2026-10-11) ---- */
  [
    'invalid_copies',
    'Numărul de exemplare nu e valid: cel puțin 1, iar un Task umbrelă are unul singur.',
  ],
  ['too_many_copies', 'Cel mult 100 de exemplare odată.'],
  // Cereri de aprobare (spec 2026-10-11)
  ['approval_forbidden', 'Doar BC și Moderatorul aprobă sau resping.'],
  ['announcement_not_pending', 'Cererea a fost deja decisă.'],
  ['event_not_pending', 'Cererea a fost deja decisă.'],
  // Also the client-side rejection form's own reason (D-15).
  ['rejection_reason_required', 'Scrie motivul respingerii.'],
  ['rejection_reason_too_long', 'Motivul are cel mult 2000 de caractere.'],
  ['announcement_not_found', 'Anunțul nu mai există.'],
  // Ruling R50 (2026-10-13)
  [
    'announcement_pin_forbidden',
    'Doar BC și Moderatorul fixează un anunț pentru toată organizația.',
  ],
  ['invalid_executors', 'Alege câte un executor pentru fiecare exemplar.'],
  /* ---- Grupuri preferate (R43) ---- */
  [
    'group_preference_forbidden',
    'Doar BCE, BC și Moderatorul își aleg grupurile preferate.',
  ],
  [
    'group_preference_locked',
    'OSUBB, Adunarea Generală și Biroul de Conducere rămân mereu selectate.',
  ],
  ['invalid_group_ids', 'Lista de grupuri nu este validă. Reîncarcă pagina.'],
  /* ---- The OSUBB Deals team and Deals (R44, R45, R47) ---- */
  ['invalid_assignment', 'Atribuția nu mai există. Reîncarcă pagina.'],
  ['assignment_team_forbidden', 'Nu poți schimba echipa OSUBB Deals.'],
  ['coordinator_not_bce', 'Coordonatorul trebuie să fie un membru BCE activ.'],
  [
    'assignment_team_duplicate',
    'Alege pe altcineva: persoana are deja un loc în echipă.',
  ],
  ['deal_code_too_long', 'Codul are cel mult 160 de caractere.'],
  ['code_only_on_deals', 'Doar un deal poate avea cod.'],
  [
    'invalid_deal_settings',
    'Un deal se publică doar din OSUBB, pentru toți membrii.',
  ],
  /* ---- Notifications (#1012, R37) ---- */
  [
    'notification_mark_all_forbidden',
    'Doar BCE, BC și Moderatorul pot marca toate notificările ca citite.',
  ],
  /* ---- Group Applications (#584, #589); already_group_member is below (#583) ---- */
  [
    'group_not_accepting_applications',
    'Acest grup nu primește cereri de înscriere.',
  ],
  ['application_pending', 'Ai deja o cerere în așteptare.'],
  ['group_not_found', 'Grupul nu mai este disponibil.'],
  ['group_apply_forbidden', 'Nu îndeplinești nivelul necesar pentru a aplica.'],
  ['application_not_found', 'Cererea nu mai este disponibilă.'],
  ['application_not_pending', 'Cererea a fost deja soluționată.'],
  ['application_withdraw_forbidden', 'Poți retrage doar propria cerere.'],
  ['invalid_application_decision', 'Alege dacă accepți sau respingi cererea.'],
  /* ---- Group structure and settings (#582) ---- */
  [
    'group_manage_forbidden',
    'Nu ai permisiunea să faci această schimbare în acest grup.',
  ],
  ['invalid_group_name', 'Scrie un nume de grup valid.'],
  ['invalid_group_category', 'Alege o categorie pentru grup.'],
  ['invalid_group_min_level', 'Alege un nivel minim valid.'],
  ['invalid_group_color', 'Alege o culoare validă.'],
  ['group_name_taken', 'Există deja un grup cu acest nume. Alege altul.'],
  ['group_archived', 'Grupul este arhivat.'],
  ['group_already_archived', 'Grupul este deja arhivat.'],
  /* ---- Unarchiving (#1110, R65) ---- */
  ['group_not_archived', 'Grupul este deja activ.'],
  [
    'group_parent_archived',
    'Grupul părinte este arhivat. Dezarhivează-l întâi pe el.',
  ],
  [
    'group_min_level_below_parent',
    'Nivelul minim nu poate fi sub nivelul minim al grupului părinte.',
  ],
  [
    'group_min_level_above_actor',
    'Nu poți cere un nivel minim mai mare decât nivelul tău.',
  ],
  [
    'group_min_level_above_children',
    'Un subgrup are un nivel minim mai mic. Schimbă întâi subgrupul.',
  ],
  ['invalid_position_title', 'Scrie un nume de funcție valid.'],
  ['position_title_required', 'Scrie cum se numește funcția responsabilului.'],
  // Client-side: an appointment names its member (Audit D-16).
  ['member_required', 'Alege un membru.'],
  ['invalid_application_level', 'Alege un nivel valid pentru cereri.'],
  [
    'application_level_below_min_level',
    'Nivelul de la care se poate cere înscrierea nu poate fi sub nivelul minim al grupului.',
  ],
  [
    'automatic_group_accepts_no_applications',
    'Un grup cu membri adăugați automat nu primește cereri de înscriere.',
  ],
  [
    'automatic_group_has_roster_members',
    'Grupul are membri adăugați manual. Scoate-i înainte de a trece la membri automați.',
  ],
  [
    'automatic_group_has_no_roster_members',
    'Grupul își adaugă membrii automat, după nivel.',
  ],
  [
    'cup_not_top_level',
    'Doar un grup fără grup părinte poate concura în Cupa Departamentelor.',
  ],
  // ADR-0009, amended 2026-10-13: the settings form already hides the box
  // outside a top-level Department; this is the server's refusal of the same.
  [
    'cup_not_department',
    'Doar un departament poate concura în Cupa Departamentelor.',
  ],
  ['organization_group_exists', 'Există deja un grup al organizației.'],
  // #756 (ruling R25): Private Groups.
  [
    'group_private',
    'Un grup privat nu primește cereri de înscriere. Membrii intră prin numire.',
  ],
  [
    'private_parent',
    'Un grup dintr-un grup privat rămâne privat cât timp grupul părinte e privat.',
  ],
  ['invalid_group_privacy', 'Alege dacă grupul este privat.'],
  [
    'private_not_allowed_for_organization',
    'Grupul organizației nu poate fi privat.',
  ],
  [
    'private_group_local_only',
    'Taskurile unui grup privat sunt doar pentru membrii lui. Alege audiența locală.',
  ],
  [
    'direct_task_local_only',
    'Un task atribuit direct este doar pentru grupul lui. Alege modul public ca să-l deschizi întregului OSUBB.',
  ],
  /* ---- R57: a public Task's Cine îl vede ---- */
  [
    'invalid_task_min_level',
    'Alege cine vede taskul dintre rolurile din listă.',
  ],
  ['task_min_level_above_actor', 'Nu poți alege un rol peste al tău.'],
  [
    'task_level_forbidden',
    'Taskul e doar pentru un rol mai mare decât al tău.',
  ],
  [
    'group_has_members_below_level',
    'Unii membri au nivelul sub noul nivel minim. Confirmă scoaterea lor.',
  ],
  ['group_has_open_work', 'Grupul are lucru neterminat.'],
  /* ---- BCE Reach (#1267, ruling R68) ---- */
  [
    'group_leader_protected',
    'Un membru BCE sau BC rămâne în funcție: doar cine conduce grupul de deasupra sau BC îl poate schimba.',
  ],
  [
    'group_has_senior_leaders',
    'În grup sau într-un subgrup are o funcție un alt membru BCE sau BC. Doar coordonatorul grupului sau BC îl poate arhiva ori șterge.',
  ],
  /* ---- Delete for good (#1017, ruling R38) ---- */
  [
    'group_protected',
    'Grupul nu poate fi șters definitiv: el sau un subgrup este grupul organizației, un grup cu membri adăugați automat ori grupul Biroului de Conducere sau al Adunării Generale ales în Setări. Îl poți arhiva.',
  ],
  [
    'group_not_empty',
    'Între timp, grupul a primit conținut. Redeschide ștergerea ca să vezi ce se șterge.',
  ],
  ['invalid_delete_mode', 'Alege ce se întâmplă cu conținutul grupului.'],
  ['nothing_to_update', 'Nu ai schimbat nimic.'],
  /* ---- The Group's application form link (#698, ruling R18) ---- */
  /* browser: update_group judges the pair with #684's Attached Link reasons
     (link_incomplete, link_label_too_long, link_url_invalid); the settings
     form renames those to these (`applicationFormFailure` in
     `lib/schemas/group.ts`), so the copy names the fields on screen. */
  ['application_form_incomplete', 'Completează și eticheta, și adresa.'],
  [
    'application_form_label_too_long',
    'Eticheta are cel mult 120 de caractere.',
  ],
  [
    'application_form_url_invalid',
    'Adresa trebuie să înceapă cu http:// sau https://.',
  ],

  /* ---- Group roster and Group Roles (#583) ---- */
  ['invalid_group_role', 'Alege o funcție validă.'],
  ['already_group_member', 'Membrul face deja parte din grup.'],
  ['group_member_not_found', 'Membrul nu mai face parte din grup.'],
  [
    'group_member_holds_role',
    'Membrul are o funcție în grup. Scoate-i întâi funcția.',
  ],
  ['group_member_not_eligible', 'Membrul nu este activ.'],
  [
    'group_member_below_min_level',
    'Membrul are nivelul sub nivelul minim al grupului.',
  ],

  /* ---- Campaigns (#556) ---- */
  [
    'campaign_manage_forbidden',
    'Nu mai ai permisiunea de a modifica această campanie.',
  ],
  ['invalid_campaign_name', 'Scrie numele campaniei.'],
  [
    'campaign_name_taken',
    'Există deja o campanie cu acest nume în grup. Alege alt nume.',
  ],
  ['campaign_not_found', 'Campania nu mai este disponibilă.'],
  ['invalid_campaign_active', 'Verifică starea campaniei.'],

  /* ---- Work Filter date range (#677, #678) ---- */
  [
    'invalid_date_range',
    'Data de sfârșit nu poate fi înaintea celei de început.',
  ],

  /* ---- Input limits (#673, ruling R8) ---- */
  ['title_required', 'Scrie titlul.'],
  ['title_too_short', 'Titlul are cel puțin 3 caractere.'],
  ['title_too_long', 'Titlul are cel mult 240 de caractere.'],
  ['description_too_long', 'Descrierea are cel mult 4000 de caractere.'],
  ['name_too_short', 'Numele are cel puțin 3 caractere.'],
  ['name_too_long', 'Numele are cel mult 240 de caractere.'],
  ['body_required', 'Scrie mesajul.'],
  ['body_too_long', 'Mesajul are cel mult 4000 de caractere.'],
  ['note_required', 'Scrie o notă.'],
  ['note_too_long', 'Nota are cel mult 2000 de caractere.'],
  ['reason_required', 'Scrie motivul.'],
  ['reason_too_long', 'Motivul are cel mult 2000 de caractere.'],
  ['deadline_in_past', 'Termenul nu poate fi în trecut.'],
  // R71: every Announcement and Deal has a Termen.
  ['announcement_deadline_required', 'Alege termenul.'],
  ['starts_at_in_past', 'Începutul nu poate fi în trecut.'],
  ['link_label_too_long', 'Numele linkului are cel mult 120 de caractere.'],
  ['link_url_invalid', 'Adresa trebuie să înceapă cu http:// sau https://.'],
  ['link_url_too_long', 'Adresa are cel mult 4096 de caractere.'],
  // R46: an Announcement or a Task carries at most ten Attached Links.
  ['too_many_links', 'Poți atașa cel mult 10 linkuri.'],
  // Security pass 2026-09-27: the column limits that had none.
  ['location_too_long', 'Locul are cel mult 400 de caractere.'],
  ['short_too_long', 'Prescurtarea are cel mult 32 de caractere.'],
  ['manager_title_too_long', 'Numele funcției are cel mult 160 de caractere.'],
  // #962: the Group Responsible position's name, the same limit.
  [
    'responsible_title_too_long',
    'Numele funcției are cel mult 160 de caractere.',
  ],
  ['position_title_too_long', 'Numele funcției are cel mult 160 de caractere.'],
  ['full_name_too_long', 'Numele complet are cel mult 240 de caractere.'],
  [
    'link_incomplete',
    'Completează și numele, și adresa linkului, sau lasă-le pe amândouă goale.',
  ],
  [
    'phone_invalid',
    'Scrie un număr de telefon valid (de exemplu 0730 655 145).',
  ],
  /* browser */
  ['link_label_required', 'Scrie numele linkului sau lasă linkul gol.'],
  ['link_url_required', 'Scrie adresa linkului sau lasă linkul gol.'],

  /* ---- Tasks: create, edit, assign, duplicate, Umbrellas ---- */
  [
    'task_command_forbidden',
    'Nu mai ai permisiunea să gestionezi taskurile acestui grup.',
  ],
  [
    'task_manage_forbidden',
    'Nu mai ai permisiunea să gestionezi taskurile acestui grup.',
  ],
  ['task_not_found', 'Taskul nu mai este disponibil.'],
  // #1017: the Task gained points after the dialog read them.
  [
    'task_has_points',
    'Taskul a acordat puncte între timp. Alege dacă le retragi odată cu taskul.',
  ],
  ['task_group_required', 'Alege exact un grup de origine.'],
  ['invalid_task_kind', 'Alege un tip de task valid.'],
  ['deadline_required', 'Alege termenul taskului.'],
  ['invalid_audience', 'Alege audiența taskului.'],
  ['invalid_assignment_mode', 'Alege atribuirea directă sau publică.'],
  [
    'invalid_executor',
    'Executorul nu mai este eligibil. Alege un membru activ care îndeplinește nivelul minim.',
  ],
  [
    'executor_not_allowed_for_public',
    'Un task public primește Executor prin lista de candidați.',
  ],
  ['invalid_campaign', 'Campania nu mai este disponibilă pentru grupul ales.'],
  ['umbrella_has_no_campaign', 'Taskul-umbrelă nu poate avea o campanie.'],
  [
    'umbrella_has_no_mode',
    'Taskul-umbrelă nu are audiență, mod de atribuire, Executor sau campanie.',
  ],
  ['task_is_umbrella', 'Acest lucru nu se poate face pentru un task-umbrelă.'],
  ['parent_not_umbrella', 'Alege un task-umbrelă valid pentru Subtask.'],
  [
    'parent_terminal',
    'Taskul-umbrelă s-a schimbat. Alege un părinte nefinalizat.',
  ],
  [
    'subtask_origin_mismatch',
    'Subtaskul trebuie să păstreze grupul de origine al taskului-umbrelă.',
  ],
  ['subtask_cannot_be_umbrella', 'Un task-umbrelă nu poate fi Subtask.'],
  ['invalid_group', 'Grupul ales nu mai este activ. Alege alt grup.'],
  [
    'subtask_origin_immutable',
    'Un subtask rămâne în grupul taskului-umbrelă. Nu îi poți schimba grupul.',
  ],
  [
    'umbrella_has_subtasks',
    'Un task-umbrelă cu subtaskuri nu își poate schimba grupul.',
  ],
  [
    'task_in_review',
    'Taskul este în verificare și nu mai poate fi editat. Verifică starea actuală.',
  ],
  ['task_terminal', 'Taskul este deja încheiat. Verifică starea actuală.'],
  [
    'task_parent_changed',
    'Taskul-umbrelă s-a schimbat între timp. Verifică starea actuală.',
  ],
  // #1132 (audit M12): the edit form sends the version it was seeded from.
  [
    'task_changed',
    'Taskul a fost modificat între timp. Reîncarcă formularul și fă din nou modificarea.',
  ],
  ['task_not_direct', 'Taskul nu mai folosește atribuirea directă.'],
  [
    'task_already_assigned',
    'Taskul are deja un Executor. Verifică starea actuală.',
  ],
  ['task_not_umbrella', 'Taskul ales nu este un task-umbrelă.'],
  [
    'umbrella_has_no_subtasks',
    'Adaugă cel puțin un subtask înainte de finalizare.',
  ],
  [
    'subtasks_not_terminal',
    'Starea subtaskurilor s-a schimbat. Verifică lista actualizată.',
  ],
  /* browser */
  ['deadline_invalid', 'Alege un termen valid, în ora României.'],
  [
    'task_group_unavailable',
    'Nu mai poți pregăti taskuri pentru grupul ales. Alege un grup disponibil.',
  ],
  [
    'parent_unavailable',
    'Taskul-umbrelă nu mai este disponibil. Alege alt părinte.',
  ],

  /* ---- Evaluations and Completed Work Requests ---- */
  // The "între 1 și 5" hint sits right above the control (Audit D-17).
  ['invalid_difficulty', 'Alege Dificultatea.'],
  ['invalid_rating', 'Alege Nota.'],
  ['evaluation_note_required', 'Scrie observațiile evaluării.'],
  ['evaluation_note_too_long', 'Observațiile au cel mult 2000 de caractere.'],
  [
    'request_not_pending',
    'Cererea a fost deja decisă. Lista a fost actualizată.',
  ],
  [
    'request_command_forbidden',
    'Nu mai ai permisiunea de a decide această cerere.',
  ],
  [
    'request_decide_forbidden',
    'Nu mai ai permisiunea de a decide această cerere.',
  ],
  ['request_not_found', 'Cererea nu mai este disponibilă.'],
  /* ---- Completed Tasks: shaped on approval, or added directly (#915) ---- */
  [
    'task_evaluate_forbidden',
    'Nu poți evalua munca acestui membru în grupul ales și nici să-i retragi punctele.',
  ],
  [
    'executor_below_min_level',
    'Voluntarul nu are nivelul minim al grupului ales. Alege alt grup.',
  ],
  [
    'executor_role_excluded',
    'BC și Moderatorul nu primesc taskuri. Alege alt voluntar.',
  ],
  /* browser */
  ['executor_required', 'Alege voluntarul.'],
  ['description_required', 'Descrierea este obligatorie.'],
  ['invalid_origin', 'Alege un grup pentru această activitate.'],
  ['request_origin_forbidden', 'Nu mai faci parte din grupul ales.'],

  /* ---- Calendar ---- */
  ['invalid_event_title', 'Scrie titlul evenimentului.'],
  ['invalid_event_type', 'Alege un tip de eveniment valid.'],
  [
    'invalid_event_interval',
    'Ora de încheiere trebuie să fie după ora de început.',
  ],
  [
    'invalid_event_capacity',
    'Capacitatea este un număr întreg între 1 și 1000.',
  ],
  // #1098 (R63): an all-day Event runs midnight to midnight, with an end.
  [
    'invalid_all_day_bounds',
    'Un eveniment de toată ziua are o primă și o ultimă zi.',
  ],
  ['invalid_event_min_level', 'Alege un nivel minim valid.'],
  ['event_group_required', 'Alege grupul evenimentului.'],
  ['event_not_found', 'Evenimentul nu mai este disponibil. Reîncarcă pagina.'],
  [
    'event_cancelled',
    'Evenimentul a fost deja anulat și nu mai poate fi modificat.',
  ],
  [
    'calendar_manage_forbidden',
    'Nu mai ai permisiunea să gestionezi evenimentele acestui grup. Reîncarcă pagina și încearcă din nou.',
  ],
  /* ---- OSUBB-wide Events (#1268, ruling R68 point 11) ---- */
  [
    'event_delete_forbidden',
    'Un eveniment OSUBB al altui autor îl pot șterge definitiv doar BC și Moderatorul. Îl poți anula.',
  ],
  [
    'event_move_forbidden',
    'Un eveniment OSUBB al altui autor rămâne al întregii organizații: doar autorul, BC și Moderatorul îl pot muta în alt grup.',
  ],
  /* ---- "Creează și un anunț" on create_event (#909) ---- */
  [
    'announcement_publish_forbidden',
    'Nu ai permisiunea să publici un anunț din acest grup. Debifează „Creează și un anunț” și creează doar evenimentul.',
  ],
  [
    'invalid_announcement_min_level',
    'Alege cine vede anunțul dintre nivelurile din listă.',
  ],
  [
    'event_min_level_below_group',
    'Nivelul ales este sub nivelul minim al grupului.',
  ],
  [
    'event_min_level_above_actor',
    'Nu poți alege un nivel minim peste nivelul tău.',
  ],
  /* browser */
  ['starts_at_required', 'Alege ora de început.'],
  ['starts_at_invalid', 'Ora de început nu există în fusul orar al României.'],
  ['ends_at_invalid', 'Ora de încheiere nu există în fusul orar al României.'],
  ['all_day_start_required', 'Alege prima zi.'],
  ['all_day_end_required', 'Alege ultima zi.'],
  ['all_day_interval', 'Ultima zi nu poate fi înaintea primei zile.'],

  /* ---- Announcements ---- */
  /* browser */
  ['announcement_group_required', 'Alege un grup din lista disponibilă.'],

  /* ---- Members and profiles ---- */
  [
    'member_manage_forbidden',
    'Nu mai ai permisiunea de a modifica acest membru. Reîncarcă pagina.',
  ],
  ['member_not_found', 'Membrul nu mai este disponibil. Reîncarcă pagina.'],
  // #905 (ruling R31): the last Moderator or BC is replaced in the same save.
  [
    'last_moderator_needs_replacement',
    'Este ultimul Moderator. Alege cine preia rolul de Moderator.',
  ],
  [
    'last_bc_needs_replacement',
    'Este ultimul membru BC. Alege cine preia rolul de BC.',
  ],
  // #1087 (ruling R59): Member Deletion takes only an account with no history.
  ['invalid_member', 'Membrul nu mai este disponibil. Reîncarcă pagina.'],
  [
    'member_has_history',
    'Contul are istoric și nu poate fi șters definitiv. Îl poți dezactiva din Roluri.',
  ],
  [
    'member_is_last_bc',
    'Este ultimul membru BC activ, așa că nu poate fi șters. Numește întâi alt membru BC.',
  ],
  [
    'member_is_last_moderator',
    'Este ultimul Moderator activ, așa că nu poate fi șters. Numește întâi alt Moderator.',
  ],
  [
    'replacement_not_needed',
    'Rolul are încă un alt deținător activ, deci nu trebuie ales un înlocuitor. Reîncarcă pagina.',
  ],
  [
    'replacement_is_last_moderator',
    'Înlocuitorul ales este ultimul Moderator. Alege pe altcineva.',
  ],
  [
    'replacement_is_last_bc',
    'Înlocuitorul ales este ultimul membru BC. Alege pe altcineva.',
  ],
  [
    'replacement_not_found',
    'Înlocuitorul ales nu mai este disponibil. Reîncarcă pagina.',
  ],
  [
    'replacement_inactive',
    'Înlocuitorul ales nu mai este activ. Alege un membru activ.',
  ],
  [
    'replacement_is_target',
    'Membrul care pierde rolul nu își poate fi propriul înlocuitor.',
  ],
  // #675 (ruling R5): the Nickname guard on `profiles`.
  ['nickname_too_short', 'Porecla are cel puțin 2 caractere.'],
  ['nickname_too_long', 'Porecla are cel mult 48 de caractere.'],
  [
    'nickname_invalid',
    'Porecla poate avea doar litere latine, cifre, spații, punct, cratimă sau underscore.',
  ],
  ['nickname_taken', 'Porecla este deja folosită de alt membru. Alege alta.'],
  /* browser */
  ['full_name_required', 'Scrie numele complet.'],
  // #932: the join date BC sets on a Member's page.
  ['joined_at_required', 'Alege data intrării.'],
  ['joined_at_invalid', 'Alege o dată din calendar.'],
  ['joined_at_in_future', 'Data intrării nu poate fi în viitor.'],
  // R58: the Universitate BC sets on a Member's page; only a UBB student is
  // granted Drept de Vot (`profiles_guard_vote_university`, PT409).
  ['invalid_university', 'Universitatea are între 2 și 240 de caractere.'],
  [
    'vote_requires_ubb_student',
    'Doar un student UBB poate primi Drept de Vot.',
  ],
  ['invalid_avatar_color', 'Alege o culoare din listă.'],
  ['email_invalid', 'Scrie o adresă de email validă.'],
  // #632: the new sign-in address is the one the Member already has.
  ['email_unchanged', 'Noua adresă este identică cu cea actuală.'],
  // #773 (ruling L19): reinvite-member, the re-sent invitation.
  [
    'already_active',
    'Membrul s-a autentificat deja, deci invitația nu se mai retrimite.',
  ],
  [
    'already_confirmed',
    'Adresa membrului este deja confirmată, deci nu are invitație de retrimis. Se conectează singur: își scrie adresa în ecranul de conectare și apasă „Trimite linkul”.',
  ],
  [
    'member_inactive',
    'Membrul nu este activ. Reactivează-l înainte de a-i retrimite invitația.',
  ],
  ['email_taken', 'Adresa este folosită deja de alt cont. Verifică adresa.'],
  [
    'email_sync_failed',
    'Nu am putut schimba adresa, așa că nu s-a modificat nimic. Încearcă din nou.',
  ],
  [
    'email_out_of_sync',
    'Adresa s-a schimbat doar pe jumătate. Anunță coordonatorul IT: trebuie corectată manual.',
  ],
  [
    'invite_failed',
    'Invitația nu a putut fi trimisă. Încearcă din nou peste câteva minute.',
  ],
  /* browser: invite-member's refusals as "Invită membru" names them (#931,
     `INVITE_REASON` in `queries/member-invitation.ts`). Every one of them
     leaves no account behind: the function rolls back what it created. */
  [
    'invite_session_expired',
    'Sesiunea a expirat. Autentifică-te din nou, apoi trimite invitația.',
  ],
  [
    'invite_forbidden',
    'Doar BC și Moderatorul pot invita membri. Reîncarcă pagina.',
  ],
  [
    'invite_email_taken',
    'Există deja un membru cu această adresă. Caută-l în listă.',
  ],
  [
    'invite_group_unavailable',
    'Unul dintre grupurile alese nu mai există și a ieșit din listă. Nu s-a trimis nicio invitație; verifică grupurile și trimite din nou.',
  ],
  /* #949: several Groups, each asked before the mail leaves. The picker
     reloads, so a Group that no longer fits drops out of the list. */
  [
    'invite_group_archived',
    'Unul dintre grupurile alese a fost arhivat între timp și a ieșit din listă. Nu s-a trimis nicio invitație; verifică grupurile și trimite din nou.',
  ],
  [
    'invite_group_below_rank',
    'Unul dintre grupurile alese cere acum un rol mai mare decât cel ales și a ieșit din listă. Nu s-a trimis nicio invitație; verifică grupurile și trimite din nou.',
  ],
  [
    'invite_group_automatic',
    'Unul dintre grupurile alese își primește acum membrii automat, după rol, și a ieșit din listă. Nu s-a trimis nicio invitație; verifică grupurile și trimite din nou.',
  ],
  [
    'invite_role_unavailable',
    'Rolul ales nu mai există. Reîncarcă pagina și alege din nou.',
  ],
  /* browser: why the CSV import skipped a row (#72, #949). */
  ['csv_row_already_exists', 'există deja'],
  ['csv_row_duplicate_in_file', 'duplicat în fișier'],
  ['csv_row_skipped', 'ignorat'],
  [
    'invite_group_refused',
    'Membrul nu poate fi adăugat în grupurile alese: unul e arhivat, își primește membrii automat sau cere un rol mai mare. Nu s-a adăugat niciun membru; verifică grupurile și trimite din nou.',
  ],

  /* ---- Role Evaluations, Promotion Thresholds and Candidates (#826, #827) ---- */
  [
    'role_evaluation_manage_forbidden',
    'Doar BC și Moderatorul pot rula o evaluare de rol.',
  ],
  ['invalid_role_evaluation_kind', 'Alege tipul evaluării.'],
  ['invalid_role_evaluation_name', 'Scrie numele evaluării.'],
  ['date_range_in_future', 'Intervalul se poate termina cel târziu ieri.'],
  // The browser's own: a date input left empty.
  ['date_required', 'Alege data.'],
  [
    'promotion_threshold_manage_forbidden',
    'Doar BC și Moderatorul pot schimba pragurile.',
  ],
  [
    'invalid_promotion_threshold',
    'Pragul este un număr întreg de cel puțin 1.',
  ],
  /* The two shares x and y (#866, ruling R30). */
  ['invalid_percent', 'Procentul trebuie să fie între 1 și 100.'],
  [
    'evaluation_percent_manage_forbidden',
    'Doar BC și Moderatorul pot schimba procentele.',
  ],
  /* The evaluation settings (R58): the Eligibility Floor, the Membership
     Cutoff and the Points Start Date, and the runs that need the first two. */
  [
    'invalid_eligibility_floor',
    'Pragul minim este un număr întreg de cel puțin 1.',
  ],
  [
    'invalid_membership_cutoff',
    'Data limită de intrare este o zi de cel târziu azi.',
  ],
  [
    'invalid_points_start_date',
    'Data de început a punctajului este o zi de cel târziu azi.',
  ],
  [
    'evaluation_settings_manage_forbidden',
    'Doar BC și Moderatorul pot schimba setările evaluărilor.',
  ],
  // eligibility_floor_not_set is the page's own gate, not a reason a function
  // raises: simulate_ and run_role_evaluation take p_floor as an argument, so
  // the Portofoliu Interne page refuses to start without a Prag minim and shows
  // this copy itself. membership_cutoff_not_set is both: the page's gate, and
  // the PT400 the server raises for a Voluntar Activ run without a cutoff.
  // Ruling 21 removed only the reasons nothing raises or shows; keep these two.
  [
    'eligibility_floor_not_set',
    'Setează pragul minim înainte de a rula o evaluare.',
  ],
  [
    'membership_cutoff_not_set',
    'Setează data limită de intrare înainte de a rula evaluarea Voluntar Activ.',
  ],
  [
    'promotion_candidate_manage_forbidden',
    'Doar BC și Moderatorul pot decide asupra candidaților.',
  ],
  [
    'promotion_candidate_not_found',
    'Candidatul nu mai este în listă. Pagina a fost actualizată.',
  ],
  [
    'promotion_candidate_decided',
    'Candidatul a fost deja decis. Pagina a fost actualizată.',
  ],
  ['invalid_rejection_reason', 'Scrie motivul respingerii.'],
  // The browser's own limit for a Promotion Candidate's rejection: 1000, under
  // its own code, so it never shadows the approval's 2000.
  [
    'candidate_rejection_reason_too_long',
    'Motivul are cel mult 1000 de caractere.',
  ],
  // The ranking of a recorded run (R58): the run was never there, or is gone.
  ['role_evaluation_not_found', 'Evaluarea nu mai există. Reîncarcă pagina.'],

  /* ---- Organization settings (#681, #512) ---- */
  [
    'org_settings_manage_forbidden',
    'Doar BC și Moderatorul pot schimba setările organizației.',
  ],
  // R66 took the last address (the adherence form) out of the settings.
  [
    'invalid_org_setting_value',
    'Valoarea nu este acceptată: grupul ales trebuie să fie activ.',
  ],
  ['value_too_long', 'Valoarea are cel mult 4096 de caractere.'],
  /* browser: #932's daily email quota */
  ['email_daily_quota_invalid', 'Scrie un număr întreg de la 0 la 99999.'],
  ['org_setting_not_found', 'Setarea nu mai există. Reîncarcă pagina.'],

  /* ---- Web Push on this device (#704) ---- */
  /* browser */
  [
    'push_subscribe_failed',
    'Nu am putut schimba notificările pe acest dispozitiv. Verifică internetul și încearcă din nou.',
  ],
  /* push_tokens_guard (security pass M2) */
  [
    'push_devices_limit',
    'Notificările sunt deja pornite pe 5 dispozitive, limita unui cont. Oprește-le pe un dispozitiv pe care nu îl mai folosești, apoi încearcă din nou.',
  ],
  [
    'push_endpoint_unsupported',
    'Browserul acesta folosește un serviciu de notificări pe care aplicația nu îl acceptă. Încearcă din Chrome, Firefox, Safari sau Edge.',
  ],
  /* ---- Push preferences (#635) ---- */
  /* browser */
  [
    'push_preference_failed',
    'Nu am putut salva preferința. Verifică internetul și încearcă din nou.',
  ],
  [
    'push_preferences_unavailable',
    'Nu am putut încărca preferințele. Verifică internetul și reîncarcă pagina.',
  ],
  /* ---- The Email Digest (#775) ---- */
  /* browser */
  [
    'email_digest_preference_failed',
    'Nu am putut salva preferința. Verifică internetul și încearcă din nou.',
  ],
  [
    'email_digest_preference_unavailable',
    'Nu am putut încărca preferința. Verifică internetul și reîncarcă pagina.',
  ],

  /* ---- The Privacy Notice (#771, ruling L16) ---- */
  ['notice_version_required', 'Reîncarcă pagina și citește politica din nou.'],
  [
    'privacy_notice_version_stale',
    'Politica de confidențialitate tocmai s-a actualizat. Citește versiunea nouă și confirm-o.',
  ],
  [
    'privacy_notice_already_acknowledged',
    'Ai confirmat deja această versiune a politicii.',
  ],
  [
    'privacy_acknowledgement_forbidden',
    'Contul tău nu este activ, așa că nu poți confirma politica.',
  ],
  [
    'privacy_acknowledgements_forbidden',
    'Doar BC și Moderatorul văd confirmările politicii de confidențialitate.',
  ],

  /* ---- The Adherence Message (R66) ---- */
  [
    'adherence_message_manage_forbidden',
    'Doar BC și Moderatorul pot schimba mesajul pentru Voluntarii Activi.',
  ],
  [
    'adherence_message_answer_forbidden',
    'Sesiunea ta nu mai este activă. Conectează-te din nou.',
  ],
  ['adherence_message_not_found', 'Mesajul nu mai este pentru tine.'],
  [
    'adherence_message_changed',
    'Mesajul tocmai a fost actualizat. Citește noua versiune.',
  ],

  /* ---- Release Notes (R73): marking Ce e nou seen ---- */
  [
    'release_note_seen_through_required',
    'Nu am putut salva noutățile văzute. Reîncarcă pagina.',
  ],
  [
    'release_note_seen_in_future',
    'Nu am putut salva noutățile văzute. Reîncarcă pagina.',
  ],
  [
    'release_note_seen_forbidden',
    'Sesiunea ta nu mai este activă. Conectează-te din nou.',
  ],

  /* ---- Forms (R67, #1232): writing a Form, its lock, archive and delete ---- */
  // R69 (#1269): a Form's writers are its Group's leadership, BC and the
  // Moderator.
  [
    'form_manage_forbidden',
    'Doar conducerea grupului, BC și Moderatorul pot scrie formularele lui.',
  ],
  ['invalid_form', 'Formularul nu mai este disponibil. Reîncarcă pagina.'],
  ['form_not_found', 'Formularul nu mai există. Reîncarcă pagina.'],
  [
    'invalid_form_instance_mode',
    'Alege cum se strâng răspunsurile: separat pe fiecare loc sau un singur set.',
  ],
  ['invalid_form_min_level', 'Alege nivelul minim din listă.'],
  ['form_description_too_long', 'Descrierea are cel mult 2000 de caractere.'],
  [
    'form_locked',
    'Formularul are deja răspunsuri, așa că poți schimba doar textele. Pentru altceva, folosește Duplică.',
  ],
  [
    'form_has_responses',
    'Formularul are răspunsuri și nu poate fi șters definitiv. Îl poți arhiva.',
  ],
  [
    'form_in_use',
    'Formularul este încă pus pe un anunț, un eveniment sau o resursă. Scoate-l de acolo, apoi șterge-l.',
  ],
  // #1231: the kind changes only while the Form has never been placed.
  [
    'form_kind_locked',
    'Formularul are deja răspunsuri sau este pus pe un anunț, un eveniment sau o resursă, așa că nu mai poți schimba unde ajung răspunsurile. Pentru altă alegere, folosește Duplică.',
  ],
  // R69 (#1269): a Form's Group changes only while its kind may, and its
  // writers set no Minimum Level above their own.
  [
    'form_group_locked',
    'Formularul are deja răspunsuri sau este pus pe un anunț, un eveniment sau o resursă, așa că nu mai poți schimba grupul. Pentru alt grup, folosește Duplică.',
  ],
  [
    'form_min_level_above_actor',
    'Nu poți alege un nivel minim peste nivelul tău.',
  ],
  ['form_archived', 'Formularul este deja arhivat.'],
  ['form_not_archived', 'Formularul nu este arhivat.'],
  [
    'invalid_questions',
    'Întrebările nu au putut fi citite. Reîncarcă pagina și încearcă din nou.',
  ],
  ['questions_required', 'Adaugă cel puțin o întrebare.'],
  ['too_many_questions', 'Un formular are cel mult 50 de întrebări.'],
  ['invalid_question_type', 'Alege tipul întrebării din listă.'],
  ['question_text_required', 'Scrie textul fiecărei întrebări.'],
  ['question_text_too_long', 'O întrebare are cel mult 600 de caractere.'],
  [
    'scale_label_too_long',
    'Eticheta de la capătul scalei are cel mult 80 de caractere.',
  ],
  ['too_few_options', 'O întrebare cu variante are cel puțin 2 variante.'],
  ['too_many_options', 'O întrebare are cel mult 20 de variante.'],
  ['option_label_required', 'Scrie textul fiecărei variante.'],
  ['option_label_too_long', 'O variantă are cel mult 240 de caractere.'],
  [
    'duplicate_option_label',
    'Două variante ale aceleiași întrebări nu pot avea același text.',
  ],
  [
    'invalid_question_id',
    'Formularul s-a schimbat între timp. Reîncarcă pagina.',
  ],
  [
    'invalid_option_id',
    'Formularul s-a schimbat între timp. Reîncarcă pagina.',
  ],
  // R69 (#1270): the editor's Grup field, before anything is sent.
  ['form_group_required', 'Alege grupul formularului.'],
  /* ---- Forms (R67, #1233): placing, answering, stopping, deleting Responses ---- */
  // R69 (#1269): placing a Group's Form, or moving the item that holds it,
  // outside that Group and the Groups below it.
  [
    'form_outside_group',
    'Formularul aparține altui grup și poate fi folosit doar în grupul lui și în grupurile de sub el.',
  ],
  ['form_not_allowed_for_deal', 'Un deal nu poate avea formular.'],
  [
    'invalid_form_instance',
    'Formularul nu mai este disponibil. Reîncarcă pagina.',
  ],
  [
    'invalid_via',
    'Formularul nu a putut fi deschis de aici. Reîncarcă pagina.',
  ],
  [
    'invalid_answers',
    'Răspunsurile nu au putut fi citite. Reîncarcă pagina și încearcă din nou.',
  ],
  [
    'answer_too_long',
    'Un răspuns scurt are cel mult 400 de caractere, iar un paragraf cel mult 4000.',
  ],
  ['answer_required', 'Răspunde la toate întrebările obligatorii.'],
  [
    'form_instance_not_found',
    'Formularul nu mai există sau nu îl poți deschide. Reîncarcă pagina.',
  ],
  ['form_closed', 'Formularul nu mai primește răspunsuri.'],
  ['form_already_answered', 'Ai trimis deja răspunsul la acest formular.'],
  [
    'form_answers_forbidden',
    'Nu poți opri sau relua răspunsurile la acest formular.',
  ],
  ['form_answers_stopped', 'Răspunsurile sunt deja oprite.'],
  ['form_answers_not_stopped', 'Formularul primește deja răspunsuri.'],
  [
    'form_instance_not_closed',
    'Răspunsurile se șterg doar după ce locul s-a închis: formularul a fost scos de acolo, ori anunțul sau resursa au fost șterse.',
  ],
  /* ---- Resurse (R67, #1237): a Group's Resources ---- */
  [
    'resource_manage_forbidden',
    'Nu ai permisiunea să gestionezi resursele acestui grup. Reîncarcă pagina și încearcă din nou.',
  ],
  ['resource_not_found', 'Resursa nu mai este disponibilă. Reîncarcă pagina.'],
  ['invalid_resource', 'Resursa nu mai este disponibilă. Reîncarcă pagina.'],
  ['invalid_resource_target', 'Alege fie un link, fie un formular.'],
  ['invalid_resource_min_level', 'Alege nivelul minim din listă.'],
  ['resource_group_required', 'Alege grupul resursei.'],
  [
    'resource_description_too_long',
    'Descrierea are cel mult 600 de caractere.',
  ],
  [
    'resource_min_level_below_group',
    'Nivelul ales este sub nivelul minim al grupului.',
  ],
  [
    'resource_min_level_above_actor',
    'Nu poți alege un nivel minim peste nivelul tău.',
  ],
  // The Resource form's own checks (#1238): the server says only
  // invalid_resource_target for either half left empty.
  ['resource_url_required', 'Scrie linkul pe care îl deschide resursa.'],
  /* A Resource's link in Resurse's words (resourceFailure renames the
     Attached Link reasons to these, 2026-12-04). */
  [
    'resource_url_invalid',
    'Linkul trebuie să înceapă cu http:// sau https://.',
  ],
  ['resource_url_too_long', 'Linkul are cel mult 4096 de caractere.'],
  ['resource_form_required', 'Alege formularul pe care îl deschide resursa.'],
  /* ---- Presence (R67, #1239): adding it, the Presence Code, giving it ---- */
  [
    'single_form_not_allowed_for_event',
    'Un eveniment primește doar un formular cu răspunsuri separate pe fiecare loc.',
  ],
  [
    'presence_points_incomplete',
    'Alege și Dificultatea, și Nota, sau niciuna.',
  ],
  ['presence_form_required', 'Alege întâi formularul prezenței.'],
  [
    'presence_points_forbidden',
    'Nu poți stabili punctele prezenței în grupul acestui eveniment.',
  ],
  [
    'event_presence_not_found',
    'Evenimentul nu mai are prezență. Reîncarcă pagina.',
  ],
  [
    'event_presence_started',
    'Cineva a dat deja codul de prezență, așa că formularul, grupul și campania evenimentului nu se mai schimbă, iar evenimentul nu mai poate fi anulat, doar șters.',
  ],
  [
    'event_not_approved',
    'Evenimentul așteaptă aprobarea BC. Codul de prezență apare după aprobare.',
  ],
  [
    'presence_stopped',
    'Prezența a fost oprită: codul nu mai este afișat și nu mai poate fi dat.',
  ],
  [
    'presence_not_open',
    'Codul de prezență se dă de cu o oră înainte de începutul evenimentului până la două ore după sfârșitul lui.',
  ],
  ['invalid_presence_code', 'Codul de prezență are 6 cifre.'],
  [
    'presence_code_invalid',
    'Codul nu este corect sau a expirat. Încearcă din nou cu cel afișat acum.',
  ],
  [
    'presence_required',
    'Formularul evenimentului se trimite după ce dai codul de prezență.',
  ],
  /* ---- Presence (R67, #1240): the points, reopening, taking off the list ---- */
  [
    'presence_form_open',
    'Formularul prezenței este încă deschis. Îl poți redeschide după ce se închide.',
  ],
  ['presence_form_not_owed', 'Toți cei prezenți au trimis deja formularul.'],
  [
    'presence_entry_not_found',
    'Membrul nu este pe lista celor prezenți. Reîncarcă pagina.',
  ],
  ['presence_removed', 'Prezența la acest eveniment a fost retrasă deja.'],
  // The points dialog's own check (#1241): a change must change something.
  ['presence_points_unchanged', 'Alege alte puncte decât cele de acum.'],
  /*
   * ---- #1143 (audit M27, L83): the refusals that had no copy ----
   * The audit's 22 (event_not_visible is now event_not_found, above), then
   * every other reason a client-callable command raises, found by the gate in
   * command-reasons.test.ts. Malformed input the app never sends still reads
   * as a sentence, never as the reason.
   */
  // The Candidate Queue and the Task lifecycle.
  ['already_candidate', 'Ești deja în coada acestui task.'],
  ['already_executor', 'Ești deja executorul acestui task.'],
  [
    'candidate_not_pending',
    'Candidatura nu mai este în coadă: a fost retrasă, aleasă sau închisă între timp.',
  ],
  ['not_a_candidate', 'Nu mai ești în coada acestui task.'],
  ['task_queue_closed', 'Coada taskului s-a închis. Nu te mai poți înscrie.'],
  ['task_not_public', 'Taskul nu are coadă de înscriere.'],
  // Also the table's word for select_task_candidate; its sheet names the
  // Candidate instead (queries/task-candidate-selection.ts).
  ['task_audience_forbidden', 'Taskul e doar pentru membrii grupului lui.'],
  ['task_executor_forbidden', 'Doar executorul taskului poate face asta.'],
  ['task_not_todo', 'Taskul nu mai este „De făcut”. Verifică starea actuală.'],
  ['task_not_in_progress', 'Taskul nu este în lucru. Verifică starea actuală.'],
  [
    'task_not_in_review',
    'Taskul nu este în verificare. Verifică starea actuală.',
  ],
  [
    'task_already_evaluated',
    'Taskul a fost deja evaluat. Verifică starea actuală.',
  ],
  [
    'task_has_no_executor',
    'Taskul nu are un executor. Verifică starea actuală.',
  ],
  ['task_not_overdue', 'Termenul taskului nu a trecut încă.'],
  [
    'task_not_evaluated',
    'Doar un task evaluat poate fi redeschis. Verifică starea actuală.',
  ],
  [
    'umbrella_cancelled',
    'Taskul-umbrelă a fost anulat, așa că subtaskul lui nu poate fi redeschis.',
  ],
  [
    'task_update_needs_confirmation',
    'Modificarea afectează acum alți membri. Verifică și confirmă din nou.',
  ],
  ['invalid_close_flag', 'Alege ce se întâmplă cu candidații rămași.'],
  ['invalid_queue_flag', 'Alege dacă deschizi sau închizi coada.'],
  [
    'invalid_links',
    'Linkurile atașate nu sunt valide. Reîncarcă pagina și încearcă din nou.',
  ],
  // Lists and pages the app asks for.
  ['invalid_list', 'Lista cerută nu este validă. Reîncarcă pagina.'],
  ['invalid_state', 'Filtrul de stare nu este valid. Reîncarcă pagina.'],
  ['invalid_sort', 'Ordinea cerută nu este validă. Reîncarcă pagina.'],
  ['invalid_page', 'Pagina cerută nu este validă. Reîncarcă pagina.'],
  ['too_many_ids', 'Prea multe elemente deodată. Reîncarcă pagina.'],
  [
    'campaign_report_forbidden',
    'Nu mai ai permisiunea să vezi raportul acestei campanii.',
  ],
  // Groups.
  [
    'group_cycle',
    'Un grup nu poate fi mutat sub unul dintre subgrupurile lui.',
  ],
  ['group_parent_not_found', 'Grupul părinte nu mai există. Reîncarcă pagina.'],
  ['invalid_group_organization', 'Alege dacă grupul este grupul organizației.'],
  ['invalid_decision_note', 'Nota nu poate conține doar spații.'],
  // Announcements and Deals.
  ['announcement_group_immutable', 'Grupul anunțului nu se mai poate schimba.'],
  [
    'announcement_audience_immutable',
    'Audiența anunțului nu se mai poate schimba.',
  ],
  [
    'announcement_kind_immutable',
    'Un anunț nu poate deveni deal, nici un deal anunț.',
  ],
  ['deal_not_found', 'Dealul nu mai există. Reîncarcă pagina.'],
  [
    'deal_code_forbidden',
    'Doar BC, Moderatorul și echipa OSUBB Deals văd codurile dealurilor.',
  ],
  ['invalid_team_role', 'Alege rolul din echipă: coordonator sau responsabil.'],
  ['invalid_team_member', 'Membrul ales nu mai este activ.'],
  // The Calendar, Notifications, Members, the account.
  ['invalid_rsvp_status', 'Alege dacă participi sau nu.'],
  ['invalid_subject', 'Notificările alese nu sunt valide. Reîncarcă pagina.'],
  [
    'notification_read_forbidden',
    'Contul tău nu este activ, așa că notificările nu pot fi marcate ca citite.',
  ],
  [
    'push_subscription_invalid',
    'Browserul a dat o adresă de notificări care nu e validă. Încearcă din nou.',
  ],
  ['invalid_member_role', 'Alege un rol din listă.'],
  ['invalid_member_status', 'Alege o stare din listă.'],
  ['not_active_member', 'Contul tău nu este activ.'],
]);

/** Every reason with copy, for tests that prove a list of reasons is covered. */
export function knownReasons(): ReadonlySet<string> {
  return new Set(REASON_COPY.keys());
}

/** The snake_case reason a command raised, when the failure carries one. */
export function commandReason(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('message' in error))
    return;
  const message = (error as { message?: unknown }).message;
  if (typeof message !== 'string') return;
  // Only a bare reason token is one of ours: anything with spaces is a
  // Postgres or transport message and must not be shown either way.
  return /^[a-z][a-z0-9_]*$/.test(message) && REASON_COPY.has(message)
    ? message
    : undefined;
}

/** The Romanian copy for a reason, or `undefined` when it is not one of ours. */
export function reasonCopy(reason: string | undefined): string | undefined {
  return reason === undefined ? undefined : REASON_COPY.get(reason);
}

/**
 * A failure, as a member should read it: the translated reason when the server
 * refused for a reason we know, the caller's fallback otherwise. A raw
 * snake_case string never escapes this function.
 */
export function commandErrorMessage(error: unknown, fallback: string): string {
  const reason = commandReason(error);
  return detailedCopy(reason, error) ?? reasonCopy(reason) ?? fallback;
}

/** A refusal's DETAIL as an object, when it is JSON. */
function refusalDetail(error: unknown): Record<string, unknown> {
  const details = (error as { details?: unknown } | null)?.details;
  if (typeof details !== 'string') return {};
  try {
    const parsed: unknown = JSON.parse(details);
    return parsed !== null &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/**
 * Copy that names what the refusal's DETAIL names. R69 (#1270): the Form
 * outside its Group's reach, by its title (`{form_id, title}`).
 */
function detailedCopy(
  reason: string | undefined,
  error: unknown,
): string | undefined {
  if (reason !== 'form_outside_group') return;
  const { title } = refusalDetail(error);
  return typeof title === 'string' && title !== ''
    ? `Formularul „${title}” aparține altui grup și poate fi folosit doar în grupul lui și în grupurile de sub el.`
    : undefined;
}

/**
 * A refusal already turned into copy. `reason` keeps the server's identifier
 * so a screen can react to a specific one — the Minimum Level form re-renders
 * its removal preview on `group_has_members_below_level` — without matching on
 * the Romanian text.
 */
export class CommandError extends Error {
  readonly reason: string | undefined;
  constructor(error: unknown, fallback: string) {
    super(commandErrorMessage(error, fallback));
    this.name = 'CommandError';
    this.reason = commandReason(error);
  }
}

/**
 * A failure as a form needs it: the reason, when it is one of ours, so the
 * form can put the message under the field it belongs to, and the copy to
 * show. A `CommandError` has already been translated; anything else is.
 */
export function describeFailure(
  error: unknown,
  fallback: string,
): { reason: string | undefined; message: string } {
  if (error instanceof CommandError)
    return { reason: error.reason, message: error.message };
  return {
    reason: commandReason(error),
    message: commandErrorMessage(error, fallback),
  };
}
