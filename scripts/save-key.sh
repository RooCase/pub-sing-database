#!/bin/bash
# Saves the SMTP2GO key in .env without showing it, checks it, and restarts the site.
# Songherders can then send tests. Public signups stay closed until MAIL_SIGNUPS=on.
cd "$(dirname "$0")/.." || exit 1
env=${PUBSINGS_ENV:-.env}
read -rsp 'Paste the SMTP2GO key, then press Enter (it stays hidden): ' key; echo
key=$(printf '%s' "$key" | tr -d '[:space:]')
[[ $key =~ ^api-[A-Za-z0-9_-]{16,}$ ]] || { echo 'That doesn’t look like an SMTP2GO key. They start with "api-". Nothing was saved.'; exit 1; }
umask 077; new=$(mktemp "$env.XXXXXX") || exit 1; trap 'rm -f "$new"' EXIT
{ grep -v '^SMTP2GO_API_KEY=' "$env"; printf 'SMTP2GO_API_KEY=%s\n' "$key"; } > "$new"; unset key
node --env-file="$new" -e '
const url = (process.env.SMTP2GO_URL ?? "https://api.smtp2go.com/v3") + "/stats/email_cycle";
fetch(url, { method: "POST", headers: { "X-Smtp2go-Api-Key": process.env.SMTP2GO_API_KEY, "Content-Type": "application/json" }, body: "{}", signal: AbortSignal.timeout(15000) })
  .then(async (r) => { const d = (await r.json()).data ?? {}; if (d.cycle_max) { console.log(`The key works. ${d.cycle_used} of ${d.cycle_max} emails used this month, which ends ${String(d.cycle_end).slice(0, 10)}.`); process.exit(0); }
    console.log(`SMTP2GO did not accept the key: ${d.error ?? `status ${r.status}`}`); process.exit(1); })
  .catch(() => { console.log("Could not reach SMTP2GO."); process.exit(1); });' || { echo 'Nothing was saved. Check that the key may send emails and read statistics, then run this again.'; exit 1; }
mv "$new" "$env" && trap - EXIT
[ -n "$PUBSINGS_ENV" ] && { echo 'Saved.'; exit 0; }
export XDG_RUNTIME_DIR=${XDG_RUNTIME_DIR:-/run/user/$(id -u)}
systemctl --user restart pubsings && echo 'Saved, and the site restarted. Setlist pages now have a Send test box.'
