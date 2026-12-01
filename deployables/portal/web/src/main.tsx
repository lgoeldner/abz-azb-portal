import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';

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
// The new interface (design-drafts/, src/v2) while it is being ported: ?v2=1 turns it on for this browser, ?v2=0
// off again. Each one loads only its own code and styles.
const flag = new URLSearchParams(location.search).get('v2');
try {
  if (flag === '1') localStorage.setItem('abz-v2', '1');
  if (flag === '0') localStorage.removeItem('abz-v2');
} catch {
  /* storage blocked: only this page */
}
let v2 = flag === '1';
try {
  v2 = v2 || localStorage.getItem('abz-v2') === '1';
} catch {
  /* storage blocked */
}

async function start() {
  const root = ReactDOM.createRoot(document.getElementById('root')!);
  if (v2) {
    const { AppV2 } = await import('./v2/App');
    root.render(
      <React.StrictMode>
        <QueryClientProvider client={client}>
          <BrowserRouter>
            <AppV2 />
          </BrowserRouter>
        </QueryClientProvider>
      </React.StrictMode>,
    );
    return;
  }
  const [{ App }] = await Promise.all([
    import('./App'),
    import('@fontsource-variable/bricolage-grotesque/opsz.css'),
    import('./styles.css'),
  ]);
  root.render(
    <React.StrictMode>
      <QueryClientProvider client={client}>
        <BrowserRouter>
          <App />
        </BrowserRouter>
        <Toaster
          position="bottom-right"
          toastOptions={{ style: { borderRadius: 'var(--radius-ui)', fontFamily: 'var(--font-sans)' } }}
        />
      </QueryClientProvider>
    </React.StrictMode>,
  );
}
void start();
