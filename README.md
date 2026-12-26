# Pub sing setlists (prototype)

Songherders enter who sang what. The setlist page, song history and RSS feed update from it.
It runs on Node with a SQLite database. (It started as a Cloudflare Worker, but no longer runs as one.)

Live copy: https://herder.tcpubsings.org, served from this Pi through the "Pub Sings" Cloudflare tunnel.

- App: `systemctl --user status|restart pubsings`. It listens on 127.0.0.1:8788 only. Settings are in `.env`.
- Tunnel: Docker container `pubsings_cloudflared`. Its token is in `~/.config/pubsings/tunnel.env`.
- Data: `data/pubsings.db`. Backed up daily; see below.
- Sign-ins: each songherder has their own. Admins invite people and hand out new password links under **Tools > Songherders**.
  From the Pi: `npm run invite -- "Full Name" admin` prints a link that works once, for 7 days. Use `archivist` instead for someone who also needs the import and fix-everywhere tools, or leave it off for a regular songherder.
- Shared passcode: works until an admin turns it off on that page. Changing `HERDER_PASSCODE` in `.env` and restarting signs everyone out.
- Tests: `npm test`
- After pulling in new code: `npm run migrate`, then restart. It saves a copy of the data first.

`npm run dev` runs whatever is in this folder at http://127.0.0.1:8787 on a fresh copy of the data (`data/dev.db`), with email off.
Restarting the Pi runs whatever is in `src/`, so make changes on a branch in a separate folder, and put them live from here.

## Versions
The code is in Git. `main`, in this folder, is what's live.

1. Start a branch in its own folder: `git worktree add ~/.cache/pubsings-NAME -b NAME`
2. Work and commit there. `bash scripts/test.sh` runs the tests.
3. Here, `git merge NAME`, then `bash scripts/deploy.sh`. It stops if anything isn't committed, and tags each version that goes live, such as `live-2026-12-26-0110`.

- See what changed: `git log --oneline`, or `git diff live-OLD live-NEW`.
- Go back: `git revert` the change, then deploy. That doesn't undo database changes; restore a backup for those.
- Not in Git, because they hold passwords or name real people: `.env`, the database, backups, old Facebook posts, lyrics files, working notes, and the one-time scripts that fixed old setlists (`.gitignore` has the list). The nightly backups cover them.

## Backups
`pubsings-backup.timer` runs `scripts/backup.js` at 02:30. Each copy is checked, saved in `backups/`, and copied to the SSD
in `/mnt/shared/.pubsings-backups`. Copies are kept for 30 days, and the first of each month for a year. The Pi's own nightly
S3 backup (`~/s3-backup`, about 03:30-04:00) then takes `backups/` and `.env` off-site.

- Back up now: `npm run backup`. Do this before a big import.
- Last run: `journalctl --user -u pubsings-backup -n 5`
- Restore: `npm run restore -- backups/pubsings-<date>-<time>.backup`. It stops the app, puts the copy in place and starts
  the app again. The replaced database is moved to `data/replaced-<number>/`, not deleted.
- Restoring can put people who unsubscribed since that backup back on the email list. The command says so; check before sending.
- Unsubscribed addresses stay in old backups for up to a year.
- The front page shows songherders a warning if no backup has fully worked for 2 days.

## Home, About and Contact
Rebuilt from the Squarespace site in `src/pages.js`, with photos in `public/photos`. The setlists are at `/setlists`; old links to `/?sing=` and `/?year=` lead there.
The form on Contact emails everyone on the **Who gets messages** page (`/herd/messages`, admins only). With nobody on it, there's no form.

### Editing those pages
Admins, and songherders marked "Can edit Home, About and Contact" on the Songherders page, get **Edit this page** on each one. Every save is a new row in `page_versions`, and any version can be brought back. The original text is in `src/site-content.js`. Added photos are in the database, so backups include them. `cleanHtml` rebuilds everything typed from a short list of allowed tags; keep it that way.

The editor is [Puck](https://puckeditor.com), in `editor/`. A page is a list of pieces (sections, columns, boxes, text, photos, videos, buttons), and `src/blocks.js` draws each one for both the site and the editor. `checkPage` in `src/site-content.js` checks what comes back.
After changing `editor/` or `src/blocks.js`, run `npm install`, then `npm run build:editor`, and commit `public/editor/`. The site runs from that built copy, so React and Puck are only needed for building. Visitors never load either. A test fails if the built copy is out of date.

## Email
Sent through SMTP2GO, on the free account shared with the Morris roster. Off until `.env` has both `SMTP2GO_API_KEY` and
`MAIL_FROM`, for example `MAIL_FROM="Twin Cities Pub Sings <setlists@tcpubsings.org>"`. Optional: `MAIL_REPLY_TO`,
`MAIL_SIGNUPS=on` (the public signup form stays hidden without it, so you can test first), and `MAIL_DAILY_LIMIT`
(default 150 of the account's 200; 10 a day are kept back for signup confirmations).
The sending domain has to be verified in SMTP2GO first. Save the key with `bash scripts/save-key.sh`. The key needs permission for `/email/send`, `/email/batch` and `/stats/email_cycle`.
Turn off SMTP2GO's own unsubscribe footer and its open and click tracking for this key.

The Morris share is set at the top of `src/mail-budget.js`: 100 emails a month, or 250 in a month that includes a quarterly
mailing (Jan, Apr, Jul and Oct). Setlists wait from the 1st to the 3rd of those months. The site asks SMTP2GO for the month's real numbers,
and a list isn't sent unless everyone fits in what's left. If an answer from SMTP2GO is lost, the site never resends by itself.

A songherder presses send on the setlist's own page, under **Share by email and Facebook**. Each setlist can be emailed once, and long lists go out over several days.
Unsubscribing deletes the address. Bounces are handled by SMTP2GO and aren't shown here.

## Importing old Facebook posts
`/herd/import` finds setlists in a PDF printed from the Facebook group (best: it keeps the dates) or in copied
text. One person's page (group > their name) prints with its right side cut off, so
that kind of PDF is refused: use the helper's copy button there. The browser turns the PDF into text with `public/pdf-text.js`. The reader is `src/import.js`; the optional browser helper
is `src/fb-helper.js`, which depends on Facebook's page layout and may need fixing when that changes.
Imported setlists keep their old post date as the publish date, so they don't flood the RSS feed.

## The hand-kept records

`data/record-2012-2024.txt` (Merlin's, Wabun, Zoom, folk club) and `data/record-shanty-2019-2024.txt` are the text of two PDFs. They were applied on December 23, 2026, and win over what came from Facebook up to November 2024. To see what applying them again would change, without changing anything:

```bash
node scripts/apply-record.js data/pubsings.db --all
```

Don't add `--write` after people have corrected these setlists by hand, because it would put the record's version back.

Misspelled or doubled songs and singers are merged on **Tools > Clean up > Same song?** and **Same person?**, which can undo each change.

## Comments, shared songs and groups

Each song can have a comment and several singers, and counts for each of them. A group on the Names page (Auld Paint) is a shortcut that fills in its members. `WORKLOG.md` says what
is being worked on, what was decided and what is waiting for an answer.

## Drafts, matches and words
**Tools > Drafts** holds every draft and every imported post that needs a look. Song and singer pages show songherders possible matches (`src/match.js`, `src/who.js`).
Words can be added to songs by people who sing here, once the writer agrees.

## First names, and setlists people send in
**Tools > Clean up > Who sang it?** guesses who a first name on an old list belongs to and says why (`src/guess.js`). Songherders pick, and can undo.

`/submit` is public. It takes a pasted list for one night and shows which nights are missing. **Tools > Setlists sent in** turns one into a private draft.
To mark a night as having no sing, or add an extra one, add a row to `odd_nights` (`extra` 0 or 1).

## Alternate titles and families
**Tools > Clean up** lists every guess waiting to be checked. On **Same song?**, answering Same song joins two names, and past setlists are only changed if you choose to correct them.
Related songs keeps two pages that link to each other. `song_relations` says how: a parody, a shared tune, an answer or the same story, and which came first.

## How songs and people are stored
Every song and person has a permanent ID, so changing a title or name changes it once and nothing gets left behind.

- `songs` has one row for each song: its web address, lead title, writers and Roud number. Words, videos, families and suggestions point to it.
- `titles` has every way a song is written. `key` is the title without case, accents, punctuation or a leading "The", and one key only ever belongs to one song.
- `people` has singers and songwriters in one list, with how each person asked to be named (`shown`). A first name nobody has matched yet has a row of its own. Names are unique, so two people who share one go by something like "Dan Baker (Duluth)". **Two people with this name?** on a singer's page (archivists only) moves the other person's nights to them.
- `performances` is one line on a setlist and points to a title. `line_singers` says who sang it, in order.
- `old_addresses` keeps web addresses that have changed, so old links still work.
- **To read:** use the `sung` view. It gives each line as text: `singer`, `song` (as written that night), `lead` (the song's lead title), `song_key` (its address) and `title_key` (that title's own key).
- **To write:** use `src/store.js` inside `db.tx(...)`, never SQL on `performances` directly. Saving a setlist keeps each line's ID, which is what lets older changes be undone.
- Changes made on Same song? and Same person? keep the rows they touched in `renames.kept`, and Undo puts those back unless they've changed since.
- `src/keep.js` remembers slow work, such as reading every credit, until anything in the database changes.
- `src/worker.js` does the slow matching on another core (`src/helper.js` starts it, `src/aside.js` hands it jobs). `src/batch.js` lets Same song? and Same person? catch up after a pause instead of after every fix.

## Signed in or not
There's one site. Signed-in songherders also see drafts, full names, and buttons to edit, publish and approve, on the normal pages.
**View as everyone else** hides all of that until they switch back or open a tool. **Edit history** (`src/audit.js`) records who changed what
since December 24, 2026. Data scripts run on the Pi aren't recorded there; they're in `WORKLOG.md`.

## Before going live
- Email needs its SMTP2GO key and domain (see above), and nothing is embedded in the Squarespace site yet.
- The shared passcode is still on. Turn it off once everyone has their own sign-in.
- Search engines are told not to list the site (`X-Robots-Tag` in `src/index.js`).
- Singers should agree to how they're named. Defaults are in `src/names.js`.
- The 1st Monday sing has no Facebook group link, because the website doesn't list one.
