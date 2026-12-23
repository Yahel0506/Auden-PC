import { QueryClient } from '@tanstack/react-query';

/** The app's one query client; modules outside React read cached results from it. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60_000,
      retry: 2,
      refetchOnWindowFocus: false,
    },
  },
});

// Auden's own queries read this device, so they run without a network; the default would leave a playlist blank.
queryClient.setQueryDefaults(['auden'], { networkMode: 'always' });
