/* Every page besides the home screen (design-drafts/page.js): a back button, the large title that moves into the
   bar when you scroll, no bar at the bottom (that is the home page's). The page says which side it belongs to. */
import { useLayoutEffect, type ReactNode } from 'react';
import { Outlet } from 'react-router-dom';
import { TopChrome, useModeClass, type Mode } from './frame';

export function PageFrame({
  title,
  sub,
  subMeta,
  mode = 'redaktion',
  back,
  children,
}: {
  title: string;
  sub?: ReactNode;
  subMeta?: boolean;
  mode?: Mode;
  back?: string;
  children: ReactNode;
}) {
  useModeClass(mode);
  useLayoutEffect(() => {
    document.documentElement.classList.add('no-dock');
    return () => document.documentElement.classList.remove('no-dock');
  }, []);
  return (
    <>
      <TopChrome title={title} back={back ?? (mode === 'redaktion' ? '/?modus=redaktion' : '/')} />
      <main>
        <header className="page hero">
          <h1 className="large-title">{title}</h1>
          {sub ? <p className={`hero-sub${subMeta ? ' q-meta' : ''}`}>{sub}</p> : null}
        </header>
        <div className="page">{children}</div>
      </main>
      <Outlet />
    </>
  );
}
