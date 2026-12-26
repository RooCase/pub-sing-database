# How the pub sings site is built

*December 26, 2026. Live at https://herder.tcpubsings.org*

The site records who sang what at Twin Cities pub sings. A songherder enters a setlist once. It then appears on the website and in the RSS feed, and can be sent to the email list or copied to Facebook. It holds 356 setlists from April 2012 on, with about 9,500 songs sung, 3,600 different songs and 850 singers' names.

It's one small program and one database file on a Raspberry Pi. There's no separate database server, and visitors' pages use no front-end framework. The one part that's built ahead of time is the page editor.

## The stack

| Part | What it uses |
|---|---|
| Language | JavaScript throughout, plus SQL, HTML and CSS, and a few shell scripts |
| Runtime | Node.js 22 |
| Web framework | Hono 5. Pages are built on the server and sent as finished HTML |
| Database | SQLite, through Node's built-in driver. One file of about 12 MB |
| In the browser | Plain JavaScript, only on pages that need it. Most forms still work without it |
| Page editor | Puck, a free drag-and-drop editor made with React. Only people editing Home, About and Contact load it |
| Look | One hand-written stylesheet, with the Libre Baskerville and Almarai fonts served from the site |
| PDF reading | pdf.js, in the browser, for old Facebook posts saved as PDFs |
| Tests | Node's built-in test runner: about 220 tests. Playwright checks pages in a real browser |

The code is about 6,100 lines for the site, 1,000 for the browser and 2,700 for tests.

## Where it runs

- **Server:** a Raspberry Pi 4 (8 GB), at home. A systemd user service keeps the program running and restarts it if it crashes.
- **Internet:** a Cloudflare tunnel, running in a Docker container, connects the Pi to the web address, so nothing has to be opened on the home router.
- **Speed:** slow work, such as matching thousands of titles, runs on a second processor core so it doesn't hold up other pages.
- **Code:** in Git, with a public copy on GitHub. Passwords, data and working notes stay on the Pi.
- **Updates:** one script runs every test, backs up the data, updates the database, restarts the site and opens every setlist to check it. It stops at the first problem.

## Outside services

| Service | Used for |
|---|---|
| Cloudflare | Web address, tunnel and encryption |
| SMTP2GO | Setlist emails, signup confirmations, password resets and Contact messages, on a free account shared with the Morris roster |
| YouTube Data API | The list of Erik's recordings, fetched by hand |
| Amazon S3 | Encrypted off-site backups for the whole Pi |

The site also links to Mainly Norfolk, Mudcat and the Roud index, but doesn't copy from them. Suggested Roud numbers came from Wikidata and Wikipedia.

## The database

Every song and person has a permanent ID. Fixing a title or name changes it in one place, and old links still work.

| Table | What a row is |
|---|---|
| `sings` | A regular sing, such as third Monday at Merlin's |
| `setlists` | One night: date, title, introduction, and draft or published |
| `performances` | One line on a setlist: a title, writer credit, comment and whether it came after the break |
| `line_singers` | Who sang that line, in order |
| `songs` | One song: its web address, lead title, writers and Roud number |
| `titles` | Each way a song's title is written. Many titles can belong to one song |
| `people` | A singer or songwriter, and how they want to be named |
| `groups`, `group_members` | A shortcut such as Auld Paint, and who's in it |
| `song_families`, `song_family_members`, `song_relations` | Songs that are related, and how: a parody, a shared tune, an answer or the same story |
| `song_words`, `videos` | Lyrics and recordings for a song |
| `herders`, `history`, `renames` | Sign-ins, who changed what, and what's needed to undo it |
| `subscribers`, `mailings`, `deliveries` | The email list and what's been sent |

In short: **sing → setlist → line → title → song**, and **line → people**.

There are about 20 more tables for things like imported posts, suggested fixes, setlists people send in, page versions, and guesses waiting to be checked. A view called `sung` puts each line back together as plain text, and most pages read from that. Changes to the database's structure are kept as numbered files in `migrations/`, 29 so far.

## Who can do what

- **Everyone:** browse, search, subscribe, suggest a fix or send in a setlist.
- **Songherders:** add, edit and publish setlists, and approve suggestions.
- **Archivists:** also import old posts, and make changes that affect every setlist.
- **Admins:** also invite people. Editing Home, About and Contact is a separate permission.

Passwords are stored scrambled with scrypt, never as text. Invitation and reset links work once and expire. Changes made on the site are logged by name.

## Backups

The database is backed up at 2:30 every morning, and each copy is checked. Copies are kept on the Pi and on a separate drive for 30 days, with one a month kept for a year. An encrypted copy then goes off-site. Songherders see a warning if backups stop for two days.

## Worth knowing

- **It all depends on one Pi and one home connection.** If either goes down, so does the site. The backups would let it be set up elsewhere.
- **It's kept out of search engines** until launch.
- **The code isn't in version control yet.** The off-site backup includes it, but a Git repository would show what changed and when.

`README.md` has the commands for running it, and `WORKLOG.md` has every decision made so far.
