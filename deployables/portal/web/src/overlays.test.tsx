import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ActionRows } from './ActionRows';
import { ConfirmDialog, Sheet } from './overlays';

const viewport = (wide: boolean) =>
  vi.stubGlobal(
    'matchMedia',
    (query: string) => ({ matches: wide, media: query, addEventListener() {}, removeEventListener() {} }) as unknown,
  );

function Host({ onConfirm = () => {} }: { onConfirm?: () => void }) {
  const [sheet, setSheet] = useState(false);
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <button onClick={() => setSheet(true)}>Sheet öffnen</button>
      <button onClick={() => setConfirm(true)}>Frage öffnen</button>
      <Sheet open={sheet} onOpenChange={setSheet} title="Enddatum ändern">
        <button>Speichern</button>
      </Sheet>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Wirklich?"
        confirmLabel="Ja"
        destructive
        onConfirm={() => {
          onConfirm();
          setConfirm(false);
        }}
      >
        Das geht nicht zurück.
      </ConfirmDialog>
    </>
  );
}

describe.each([
  ['phone', false],
  ['wide screen', true],
])('Sheet on a %s', (_name, wide) => {
  it('opens as a labelled dialog and closes with its close button', async () => {
    viewport(wide);
    render(<Host />);
    fireEvent.click(screen.getByRole('button', { name: 'Sheet öffnen' }));
    const dialog = await screen.findByRole('dialog', { name: 'Enddatum ändern' });
    expect(within(dialog).getByRole('button', { name: 'Speichern' })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Schließen' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('ConfirmDialog', () => {
  it('runs the action only through its confirm button, not by cancelling', async () => {
    const onConfirm = vi.fn();
    render(<Host onConfirm={onConfirm} />);
    fireEvent.click(screen.getByRole('button', { name: 'Frage öffnen' }));
    let dialog = await screen.findByRole('alertdialog', { name: 'Wirklich?' });
    expect(within(dialog).getByText('Das geht nicht zurück.')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(onConfirm).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Frage öffnen' }));
    dialog = await screen.findByRole('alertdialog', { name: 'Wirklich?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ja' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});

describe('ActionRows', () => {
  it('renders groups separately, skips empty ones and respects disabled rows', () => {
    const open = vi.fn();
    const blocked = vi.fn();
    render(
      <ActionRows
        groups={[
          [{ label: 'Enddatum ändern', detail: '1. Juni 2099', nav: true, onClick: open }],
          [],
          [{ label: 'Löschen', destructive: true, disabled: true, onClick: blocked }],
        ]}
      />,
    );
    const region = screen.getByRole('region', { name: 'Aktionen' });
    expect(region.children).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: /^Enddatum ändern/ }));
    expect(open).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }));
    expect(blocked).not.toHaveBeenCalled();
  });
});
