// Limits how often something can happen, per address and overall. Kept in memory, so a restart clears it.
export function limiter({ minutes, perAddress, overall }) {
  let hits = [];
  return {
    blocked(key, now = Date.now()) {
      hits = hits.filter((h) => now - h.at < minutes * 60_000);
      return hits.length >= overall || hits.filter((h) => h.key === key).length >= perAddress;
    },
    record(key, now = Date.now()) { hits.push({ key, at: now }); },
    // Takes back the latest try, once it turns out to be fine.
    forgive(key) { const i = hits.findLastIndex((h) => h.key === key); if (i >= 0) hits.splice(i, 1); },
  };
}

// One home or phone usually gets a whole IPv6 /64, so count that as one address.
export const addressKey = (ip) => (ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip);
