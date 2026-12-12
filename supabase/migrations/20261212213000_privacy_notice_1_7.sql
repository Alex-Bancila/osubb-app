-- #1271 (R69, #1269): the Privacy Notice moves to version 1.7.
--
-- docs/legal/politica-de-confidentialitate.md and its app copy
-- (app/src/screens/privacy/PrivacyNoticeContent.tsx) now read "Versiunea 1.7"
-- in the same pull request as this migration. Section 4, Cine vede datele
-- tale, adds that the Coordinators of the Group a Form belongs to, and those of
-- the Groups above it, read all its answers, including once the Form is no
-- longer used or has been archived; section 6, Cât păstrăm datele, says the
-- same about the answers a Form keeps after it is no longer in use. The
-- version moves by migration, in the change that ships the text: the server
-- must never ask for a version the app cannot display.
--
-- Production asks for 1.6 (Released 2026-12-07). This migration must reach
-- production in the same Release as #1269's migration, which gives a Group's
-- leadership that reading, never after it, so that the new reader is named
-- before they read anything. Every Member who acknowledged 1.6 is asked again:
-- acknowledge_privacy_notice('1.6') now answers PT409
-- privacy_notice_version_stale. The earlier rows stay as the record of what
-- each Member was shown.
--
-- Only a version below 1.7 moves, so a database already at 1.7 or later is
-- left as it is (the comparison is numeric per part: 1.10 is above 1.9). The
-- row's updated_by stays null -- a migration is not a Member -- and the
-- updated_at trigger stamps the change. No function, grant or policy changes.

update public.org_settings
   set value = '1.7',
       updated_by = null
 where key = 'privacy_notice_version'
   and pg_catalog.string_to_array(value, '.')::integer[] < array[1, 7];
