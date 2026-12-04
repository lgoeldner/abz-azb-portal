import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from './app/App';

// Vite dev serves index.html itself; Go adds data-env from ENV_LABEL everywhere else (environment marker in index.css).
if (import.meta.env.DEV && !document.documentElement.dataset.env) document.documentElement.dataset.env = 'dev';

const client = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, error) => !('status' in error && [401, 403, 404].includes(Number(error.status))) && count < 1,
      staleTime: 15000,
      refetchOnWindowFocus: true,
    },
    mutations: { retry: false },
  },
});
// The flag of the transition (?v2=1) is gone; forget it in browsers that still keep it
try {
  localStorage.removeItem('abz-v2');
} catch {
  /* storage blocked */
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);
