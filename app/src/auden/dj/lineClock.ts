// DjLineClock (the phone's HomeScreen.kt): where the DJ banner's lines are, from
// one clock for the whole app. Each line comes in a word at a time, holds and
// goes, then the next; scrolling the banner away and back never starts it over.

export const WORD_MS = 170;
export const HOLD_MS = 2600;
export const LEAVE_MS = 420;
export const TICK_MS = 50;

const start = Date.now();

export interface LinePosition {
  line: number;
  wordsIn: number;
  leaving: boolean;
}

/** The position `elapsed` ms into the cycle of lines of `wordCounts` words each. */
export function lineAt(wordCounts: number[], elapsed = Date.now() - start): LinePosition {
  const cycles = wordCounts.map((n) => n * WORD_MS + HOLD_MS + LEAVE_MS);
  let t = Math.max(0, elapsed) % (cycles.reduce((a, b) => a + b, 0) || 1);
  for (let line = 0; line < cycles.length; line++) {
    if (t >= cycles[line]!) {
      t -= cycles[line]!;
      continue;
    }
    const words = wordCounts[line]!;
    const typing = words * WORD_MS;
    if (t < typing) return { line, wordsIn: Math.floor(t / WORD_MS), leaving: false };
    return { line, wordsIn: words, leaving: t >= typing + HOLD_MS };
  }
  return { line: 0, wordsIn: 0, leaving: false };
}
