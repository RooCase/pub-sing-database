#!/bin/bash
# Puts the code in this folder live: tests, backup, migrations, restart, then opens every public page.
# Stops at the first problem. Restarting the Pi also loads whatever is in src, so don't leave work half done.
cd "$(dirname "$0")/.." || exit 1
# Every live version is a commit, so it can always be found again.
[ "$(git branch --show-current)" = main ] || { echo 'This folder is not on main, stopping. Nothing changed.'; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo 'Commit these first, then run this again. Nothing changed.'; git status --short | head -20; exit 1; }
H=https://herder.tcpubsings.org; export XDG_RUNTIME_DIR=/run/user/$(id -u)
bash scripts/test.sh || { echo 'Tests failed, stopping. Nothing changed.'; exit 1; }
timeout 60 npm run backup 2>&1 | grep Backed || { echo 'Backup failed, stopping. Nothing changed.'; exit 1; }
node scripts/migrate.js 2>&1 | grep -v 'Exper\|trace-w'; [ "${PIPESTATUS[0]}" = 0 ] || { echo 'Migration failed, stopping.'; exit 1; }
systemctl --user restart pubsings
for i in $(seq 25); do curl -s -o /dev/null http://127.0.0.1:8788/ && break; sleep .4; done
systemctl --user is-active pubsings
for u in / /about /contact /setlists /songs /singers /writers /submit /feed.xml /subscribe; do curl -s -m 20 -o /dev/null -w "%{http_code} $u\n" "$H$u"; done | grep -v '^200' || echo 'main pages open'
sqlite3 -readonly data/pubsings.db "select '/setlists/'||s.slug||'/'||l.date from setlists l join sings s on s.id=sing_id where l.status='published'" | timeout 80 xargs -P 6 -I{} curl -s -m 20 -o /dev/null -w '%{http_code}\n' "$H{}" | sort | uniq -c | sed 's/^/setlists: /'
T=live-$(date +%Y-%m-%d-%H%M); git tag "$T" && echo "Tagged $T"
echo 'DEPLOYED'
