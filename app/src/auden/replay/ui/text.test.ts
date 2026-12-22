import { describe, expect, it } from 'vitest';
import { whenText } from './text';
import { ReplayPeriod, type ReplaySummary } from '../summary';

const month = (m: number) => ({ label: { kind: 'MONTH', year: 2026, month: m }, offset: -1, period: ReplayPeriod.MONTH }) as unknown as ReplaySummary;

describe('whenText', () => {
  it('capitalises the month in English ("in June") and keeps the other languages lower case', () => {
    expect(whenText(month(6), 'en-US')).toBe('in June');
    expect(whenText(month(6), 'es')).toBe('in junio');
    expect(whenText(month(6), 'fr')).toBe('in juin');
  });
});
