import type { SourceId, TargetId, Unit } from './model';

// A stopped transfer, kept so it can be taken up again: what was being brought over and what is done. Done units
// are never written twice (an account playlist made again would be a duplicate).

const KEY = 'auden:transfer:resume';

export interface ResumeRecord {
  source: SourceId;
  target: TargetId;
  units: Unit[];
  done: string[];
}

export function readResume(): ResumeRecord | null {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<ResumeRecord> | null;
    if (!r || !Array.isArray(r.units) || !Array.isArray(r.done) || (r.source !== 'ytmusic' && r.source !== 'spotify') || (r.target !== 'device' && r.target !== 'ytmusic')) return null;
    const units = r.units.filter((u): u is Unit => !!u && typeof u.id === 'string' && typeof u.ref === 'string' && typeof u.title === 'string');
    const done = r.done.filter((d): d is string => typeof d === 'string' && units.some((u) => u.id === d));
    return units.length && done.length < units.length ? { source: r.source, target: r.target, units, done } : null;
  } catch {
    return null;
  }
}

export function writeResume(record: ResumeRecord): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(record));
  } catch {
    /* full or unavailable: the stop is just not resumable */
  }
}

export function clearResume(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
}
