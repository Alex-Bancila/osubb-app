-- #1236 (R67, umbrella #1231): the Privacy Notice moves to version 1.6.
--
-- docs/legal/politica-de-confidentialitate.md and its app copy
-- (app/src/screens/privacy/PrivacyNoticeContent.tsx) now read "Versiunea 1.6"
-- in the same pull request as this migration. Section 2, Ce date prelucrăm,
-- adds a Form's answers (public.form_responses and public.form_answers,
-- 20261202135150_forms.sql, answered through 20261202162022_form_answers.sql)
-- and Presence at Events (public.event_presence_entries and the wrong-code
-- record private.presence_code_misses, 20261203011827_event_presence.sql, with
-- the points of 20261203031559_event_presence_points.sql); section 4, Cine
-- vede datele tale, says who reads them; section 6, Cât păstrăm datele, says
-- what happens to the answers once a Form is no longer in use. The version moves by migration, in
-- the change that ships the text: the server must never ask for a version the
-- app cannot display.
--
-- Production asks for 1.5 (Released 2026-11-13). This migration must reach
-- production in the same Release as the Forms and Presence migrations above,
-- never after them, so that the new data is named before any of it is stored.
-- Every Member who acknowledged 1.5 is asked again:
-- acknowledge_privacy_notice('1.5') now answers PT409
-- privacy_notice_version_stale. The earlier rows stay as the record of what
-- each Member was shown.
--
-- Only a version below 1.6 moves, so a database already at 1.6 or later is
-- left as it is (the comparison is numeric per part: 1.10 is above 1.9). The
-- row's updated_by stays null -- a migration is not a Member -- and the
-- updated_at trigger stamps the change. No function, grant or policy changes.

update public.org_settings
   set value = '1.6',
       updated_by = null
 where key = 'privacy_notice_version'
   and pg_catalog.string_to_array(value, '.')::integer[] < array[1, 6];
