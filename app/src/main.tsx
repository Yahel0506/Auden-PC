import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { installGlassFlex } from '@/components/liquid/glassFlex';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { queryClient } from '@/lib/queryClient';
import { routes } from '@/routes';
import '@/styles/global.css';
import { applyAccent, useAccent } from '@/auden/accent/accent';
import { applyGlass, useGlass } from '@/auden/appearance/glass';
import '@/auden/appearance/display';
import '@/lib/reduceMotion';
import { observeShapes } from '@/auden/appearance/shape/observe';

observeShapes();

const router = createBrowserRouter(routes);

applyAccent(useAccent.getState().accent);
applyGlass(useGlass.getState().solid, useGlass.getState().opacity);

installGlassFlex();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
