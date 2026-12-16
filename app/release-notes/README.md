One file per change a Member would notice, named `<yyyy-mm-dd>-<slug>.json` (lowercase letters, digits and hyphens).
Fields: `title` (up to 80 characters), `body` (plain text, one or two sentences, 1 to 300 characters), `minimumRole` (`recrut`, `voluntar`, `activ`, `vot`, `bce`, `bc`, `moderator`), and optionally `link` (an in-app path such as `/taskuri`) with `linkCapability` (a name from `Capabilities`, so **Vezi** shows only to who can open it).
Never rename a released file: to reword a note, edit it in place. Deleting a note and adding it again shows it again as new.
Write a fix only when Members ran into the bug; skip internal changes.
`note-schema.test.ts` parses every file here, so a malformed note fails CI.
