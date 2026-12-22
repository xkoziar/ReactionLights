import { File, Paths } from 'expo-file-system';
import type { Library } from './stats';

// Alternate snapshots so an interrupted write leaves the previous one intact.
let revision = 0;
const slot = (n:number) => new File(Paths.document, 'players-'+(n%2)+'.json');

export function loadLibrary(): Library {
  let latest: Library | undefined;
  let found = false;
  for (const n of [0,1]) {
    const file = slot(n);
    if (!file.exists) continue;
    found = true;
    try {
      const row = JSON.parse(file.textSync());
      if (row.revision >= revision && Array.isArray(row.data.players)) {
        revision = row.revision;
        latest = row.data;
      }
    } catch { /* Try the other snapshot. */ }
  }
  if (found && !latest) throw new Error('Profily nelze načíst.');
  return latest ?? {players:[],showResults:false};
}

export function saveLibrary(data: Library) {
  const next = revision+1;
  slot(next).write(JSON.stringify({revision:next,data}));
  revision = next;
}

