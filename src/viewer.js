// Who is looking at the current page: { me, asPublic, path, fixes, words, addresses }. The page frame reads it, so it needn't be passed around.
import { AsyncLocalStorage } from 'node:async_hooks';
export const viewer = new AsyncLocalStorage();
