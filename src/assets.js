// Where pages load scripts and styles from. The server adds a version, so caches never hand out old files after an update.
let base = '';
export const setAssetBase = (b) => { base = b; };
export const asset = (path) => base + path;
