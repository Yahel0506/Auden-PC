// Isolated visual fixture entrypoint. It is not imported by the product build.
import '@/auden/appearance/shape/start';
import { QueryClientProvider } from '@tanstack/react-query';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { YTMusic } from 'youtubei.js/web';
import { PageHeader } from '@/components/PageHeader';
import { Shelves } from '@/components/music/ShelfView';
import { mapHome } from '@/data/music/mappers';
import { queryClient } from '@/lib/queryClient';
import { AppShell } from '@/shell/AppShell';
import '@/styles/global.css';
import { applyAccent, useAccent } from '@/auden/accent/accent';

applyAccent(useAccent.getState().accent);
import browseHome from '../../fixtures/innertube/browse-home.json';

const palette = ['#5b3a68', '#315c68', '#79544c', '#4b5f3f', '#675f38'];
const feed = new YTMusic.HomeFeed({ success: true, status_code: 200, data: browseHome } as never, {} as never);
const shelves = mapHome(feed).map((shelf, shelfIndex) => ({
  ...shelf,
  items: shelf.items.map((item, itemIndex) => ({
    ...item,
    // Catalog labels and ordering come from the captured fixture; image bytes are local and stable.
    thumbnail: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="${palette[(shelfIndex + itemIndex) % palette.length]}"/><circle cx="200" cy="200" r="104" fill="#ffffff" fill-opacity=".18"/><circle cx="200" cy="200" r="43" fill="#171717" fill-opacity=".3"/></svg>`)}`,
  })),
}));

function FixtureHome() {
  return (
    <>
      <PageHeader title="Home · fixture data" />
      <Shelves shelves={shelves} />
    </>
  );
}

const router = createBrowserRouter([{
  element: <AppShell />,
  children: [{ path: '*', element: <FixtureHome /> }],
}]);

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <RouterProvider router={router} />
  </QueryClientProvider>,
);
