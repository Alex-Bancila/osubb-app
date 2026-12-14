-- #1280 (R70, #1278 and #1279): the Privacy Notice moves to version 1.8.
--
-- docs/legal/politica-de-confidentialitate.md and its app copy
-- (app/src/screens/privacy/PrivacyNoticeContent.tsx) now read "Versiunea 1.8"
-- in the same pull request as this migration. Section 4, Cine vede datele
-- tale, adds that whoever sees a Form's answers may also download them into
-- an Excel file, and that BC, BCE and the Moderator may add the email and the
-- phone to it; section 6, Cât păstrăm datele, says that such a file is a copy
-- outside the application, which deleting a Response, a Form or an account
-- does not reach, kept only as long as needed, never passed outside the
-- organisation, and then deleted. The version moves by migration, in the
-- change that ships the text: the server must never ask for a version the app
-- cannot display.
--
-- This migration must reach production in the same Release as #1279, which
-- puts Descarcă on Răspunsuri, never after it, so that the download is named
-- before anyone can use it. Every Member who acknowledged 1.7 (or an older
-- version) is asked again: acknowledge_privacy_notice('1.7') now answers
-- PT409 privacy_notice_version_stale. The earlier rows stay as the record of
-- what each Member was shown.
--
-- Only a version below 1.8 moves, so a database already at 1.8 or later is
-- left as it is (the comparison is numeric per part: 1.10 is above 1.9). The
-- row's updated_by stays null -- a migration is not a Member -- and the
-- updated_at trigger stamps the change. No function, grant or policy changes.

update public.org_settings
   set value = '1.8',
       updated_by = null
 where key = 'privacy_notice_version'
   and pg_catalog.string_to_array(value, '.')::integer[] < array[1, 8];
