import { useEffect, useMemo, useState } from 'react';
import { FALLBACK_COLOURS, accentFrom, artColours, glowsOf, NO_PICTURE_GLOWS } from '@/lib/artPalette';
import type { Rgb } from '@/lib/meshPalette';
import type { ReplayYear, YearSlide } from '../../year';

/** What a card is coloured with, from the picture it shows: the liquid's two lights and its highlight. */
export interface CardColours {
  glows: readonly [Rgb, Rgb];
  accent: string;
}

const css = ([r, g, b]: Rgb) => `rgb(${r},${g},${b})`;

/** With no picture, or one that could not be read: the phone's own stand-ins. */
export const PLAIN: CardColours = { glows: NO_PICTURE_GLOWS, accent: css(accentFrom(FALLBACK_COLOURS)) };

export const coloursFrom = (colours: readonly Rgb[] | null): CardColours => (colours ? { glows: glowsOf(colours), accent: css(accentFrom(colours)) } : PLAIN);

/** Every card's colours by its picture, asked for when the story opens; undefined for one still being worked out. */
export function useYearColours(year: ReplayYear): (slide: YearSlide) => CardColours | undefined {
  const urls = useMemo(() => [...new Set(year.slides.flatMap((s) => year.pictureOf(s) ?? []))], [year]);
  const [known, setKnown] = useState<ReadonlyMap<string, CardColours>>(new Map());
  useEffect(() => {
    let live = true;
    for (const url of urls) {
      void artColours(url).then((colours) => {
        if (live) setKnown((before) => new Map(before).set(url, coloursFrom(colours)));
      });
    }
    return () => {
      live = false;
    };
  }, [urls]);
  return (slide) => {
    const url = year.pictureOf(slide);
    return url ? known.get(url) : PLAIN;
  };
}
