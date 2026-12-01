/* The Redaktion mode of the home screen (design-drafts/app.js, redaktion.js): the ticket carousel and the
   Redaktion's sections. Filled in with the tickets port. */
import type { DockProps } from '../chrome/frame';

export function RedaktionPane() {
  return (
    <div className="page rd">
      <p className="sec-foot">Tickets folgen.</p>
    </div>
  );
}

export function useRedaktionBar(_active: boolean): Omit<DockProps, 'steckbriefOpen'> {
  return {
    capTitle: 'Erledigt',
    panelTitle: 'Erledigt',
    panelEmpty: 'Noch nichts erledigt.',
    ring: { open: 0, done: 0 },
    groups: [],
  };
}
