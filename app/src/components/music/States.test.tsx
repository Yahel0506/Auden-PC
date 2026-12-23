import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { LoadError } from './States';

it('never shows the browser\'s own words for a missing network, and keeps any other reason', () => {
  expect(renderToStaticMarkup(<LoadError error={new Error('Failed to fetch')} onRetry={() => {}} />)).not.toContain('Failed to fetch');
  expect(renderToStaticMarkup(<LoadError error={new Error('HTTP 503')} onRetry={() => {}} />)).toContain('HTTP 503');
});
