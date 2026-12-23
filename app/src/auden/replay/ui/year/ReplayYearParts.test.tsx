import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Cover } from './ReplayYearParts';

it('asks for a cover as large as it is drawn, not the 120 px one the history keeps', () => {
  const html = renderToStaticMarkup(<Cover url="https://yt3.googleusercontent.com/abc=w120-h120-l90-rj" label="" size={280} />);
  expect(html).not.toContain('=w120-');
  expect(html).toMatch(/=w(544|1200)-/);
});
