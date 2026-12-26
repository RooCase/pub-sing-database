#!/bin/bash
# Saves a YouTube API key in its own private file, without showing it, once YouTube accepts it. The website never sees it.
cd "$(dirname "$0")/.." || exit 1
env=${YOUTUBE_ENV:-.env.youtube}
read -rsp 'Paste the YouTube key, then press Enter (it stays hidden): ' key; echo
key=$(printf '%s' "$key" | tr -d '[:space:]')
[[ $key =~ ^[A-Za-z0-9_.-]{30,200}$ ]] || { echo 'That doesn’t look like a YouTube key. Nothing was saved.'; exit 1; }
umask 077; new=$(mktemp "$env.XXXXXX") || exit 1; trap 'rm -f "$new"' EXIT
printf 'YOUTUBE_API_KEY=%s\n' "$key" > "$new"; unset key
node --env-file="$new" --input-type=module -e '
import { ask } from "./src/youtube.js";
try { const d = await ask("channels", { part: "statistics", forHandle: "@Saltydogshanty" }, process.env.YOUTUBE_API_KEY, process.env.YOUTUBE_URL); console.log(`The key works. YouTube counts ${d.items?.[0]?.statistics?.videoCount ?? "?"} videos on the channel.`); }
catch (e) { console.log(/^YouTube said/.test(e.message) ? e.message : "Could not reach YouTube."); process.exit(1); }' || { echo 'Nothing was saved. If you just turned the API on, wait a few minutes and run this again.'; exit 1; }
mv "$new" "$env" && trap - EXIT && echo 'Saved.'
