-- #1287 (R72, #1286): the Privacy Notice moves to version 1.9.
--
-- docs/legal/politica-de-confidentialitate.md and its app copy
-- (app/src/screens/privacy/PrivacyNoticeContent.tsx) now read "Versiunea 1.9"
-- in the same pull request as this migration. Section 4, Cine vede datele
-- tale, adds that BC and the Moderator may download a finished Role
-- Evaluation into an Excel file -- the values it ran with, its ranking with
-- each Member's name, Role at the time, points and place, and its Promotion
-- Candidates and Retention Signals with what was decided since -- that an
-- Adunarea Generală evaluation's file holds only the Voluntari cu Drept de
-- Vot, and that BC and the Moderator may add the email and the phone to it.
-- Section 6, Cât păstrăm datele, widens the bullet on downloaded files to
-- both kinds of file: a copy made at the moment of download, outside the
-- application, which nothing changed afterwards reaches, kept only as long as
-- needed, never passed outside the organisation, and then deleted. The
-- version moves by migration, in the change that ships the text: the server
-- must never ask for a version the app cannot display.
--
-- This migration must reach production in the same Release as #1286, which
-- puts Descarcă on Istoricul evaluărilor, never after it, so that the download
-- is named before anyone can use it. Every Member who acknowledged 1.8 (or an
-- older version) is asked again: acknowledge_privacy_notice('1.8') now answers
-- PT409 privacy_notice_version_stale. The earlier rows stay as the record of
-- what each Member was shown.
--
-- Only a version below 1.9 moves, so a database already at 1.9 or later is
-- left as it is (the comparison is numeric per part: 1.10 is above 1.9). The
-- row's updated_by stays null -- a migration is not a Member -- and the
-- updated_at trigger stamps the change. No function, grant or policy changes.

update public.org_settings
   set value = '1.9',
       updated_by = null
 where key = 'privacy_notice_version'
   and pg_catalog.string_to_array(value, '.')::integer[] < array[1, 9];
