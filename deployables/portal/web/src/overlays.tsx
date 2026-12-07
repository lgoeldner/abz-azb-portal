/* Short tasks open in a sheet, final decisions in a confirmation dialog (Base UI, like the account menu in App.tsx).
   Sheet: bottom sheet below 651px (pull down or tap the backdrop to close), centred card from 651px.
   ConfirmDialog: centred alert on every size; the backdrop does not answer it, only its two buttons do.
   Radii by nesting depth: a surface of 24px with 16px padding holds groups of 8px (24 - 16). */
import { AlertDialog } from '@base-ui/react/alert-dialog';
import { Dialog } from '@base-ui/react/dialog';
import { Drawer } from '@base-ui/react/drawer';
import { X } from 'lucide-react';
import { useSyncExternalStore, type ReactNode } from 'react';

const wideQuery = '(min-width: 651px)';
function useWide() {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(wideQuery);
      query.addEventListener('change', onChange);
      return () => query.removeEventListener('change', onChange);
    },
    () => window.matchMedia(wideQuery).matches,
    () => false,
  );
}

// Portals go into the themed workspace element so the Redaktion tokens (colours, radius) also apply in sheets.
const themeRoot = () => document.querySelector<HTMLElement>('[data-workspace]') ?? undefined;

const backdrop =
  'fixed inset-0 z-50 bg-black/30 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0 motion-reduce:transition-none';
const surface = 'bg-white text-ink shadow-lg outline-none ring-1 ring-black/5 [--color-pill:#e4e6e9]';
const closeButton =
  'grid size-11 flex-none place-items-center rounded-full text-muted hover:bg-pill hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink';
const titleClass = 'min-w-0 break-words text-xl font-extrabold leading-tight tracking-tight';

export function Sheet({
  open,
  onOpenChange,
  title,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
}) {
  const wide = useWide();
  const head = (Title: typeof Dialog.Title, Close: typeof Dialog.Close) => (
    <div className="flex flex-none items-center justify-between gap-3 pl-5 pr-2 pt-2 pb-1">
      <Title className={titleClass}>{title}</Title>
      <Close aria-label="Schließen" className={closeButton}>
        <X aria-hidden="true" className="size-5" />
      </Close>
    </div>
  );
  const body = 'min-h-0 min-w-0 overflow-y-auto overflow-x-hidden overscroll-contain p-4';
  if (wide)
    return (
      <Dialog.Root open={open} onOpenChange={onOpenChange}>
        <Dialog.Portal container={themeRoot()}>
          <Dialog.Backdrop className={backdrop} />
          <Dialog.Viewport className="fixed inset-0 z-50 grid place-items-center p-4">
            <Dialog.Popup
              className={`flex max-h-[min(40rem,calc(100dvh-2rem))] w-[min(30rem,100%)] min-w-0 flex-col rounded-[24px] transition-[transform,opacity] duration-150 ease-out data-[ending-style]:scale-95 data-[starting-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0 motion-reduce:transition-none ${surface}`}
            >
              {head(Dialog.Title, Dialog.Close)}
              <div className={body}>{children}</div>
            </Dialog.Popup>
          </Dialog.Viewport>
        </Dialog.Portal>
      </Dialog.Root>
    );
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange} swipeDirection="down">
      <Drawer.Portal container={themeRoot()}>
        <Drawer.Backdrop className={backdrop} />
        <Drawer.Viewport className="fixed inset-0 z-50">
          <Drawer.Popup
            className={`fixed inset-x-0 bottom-0 mx-auto flex max-h-[85dvh] w-full min-w-0 max-w-[42rem] flex-col rounded-t-[24px] rounded-b-none pb-[env(safe-area-inset-bottom)] transition-[transform,opacity] duration-200 ease-out [transform:translateY(var(--drawer-swipe-movement-y,0px))] data-[swiping]:transition-none data-[ending-style]:[transform:translateY(100%)] data-[starting-style]:[transform:translateY(100%)] after:absolute after:inset-x-0 after:top-full after:h-[50dvh] after:bg-white motion-reduce:transition-none ${surface}`}
          >
            <span aria-hidden="true" className="mx-auto mt-2.5 h-1.5 w-10 flex-none rounded-full bg-pill" />
            {head(Drawer.Title as typeof Dialog.Title, Drawer.Close as typeof Dialog.Close)}
            <Drawer.Content className={body}>{children}</Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

/** Buttons at the foot of a sheet: one primary capsule, optionally a secondary next to it. */
export const sheetButton = {
  primary:
    'inline-flex min-h-11 flex-1 items-center justify-center rounded-full bg-ink px-5 py-2.5 text-[15px] font-bold text-white hover:bg-accent disabled:cursor-not-allowed disabled:opacity-60',
  secondary:
    'inline-flex min-h-11 flex-1 items-center justify-center rounded-full bg-pill px-5 py-2.5 text-[15px] font-bold text-ink hover:bg-pop disabled:cursor-not-allowed disabled:opacity-60',
  danger:
    'inline-flex min-h-11 flex-1 items-center justify-center rounded-full bg-bad px-5 py-2.5 text-[15px] font-bold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60',
};

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  children,
  confirmLabel,
  cancelLabel = 'Abbrechen',
  destructive = false,
  busy = false,
  error,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  error?: ReactNode;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal container={themeRoot()}>
        <AlertDialog.Backdrop className={backdrop} />
        <AlertDialog.Viewport className="fixed inset-0 z-[60] grid place-items-center p-4">
          <AlertDialog.Popup
            className={`flex max-h-[calc(100dvh-2rem)] w-[min(26rem,100%)] min-w-0 flex-col gap-2 overflow-y-auto rounded-[24px] p-6 transition-[transform,opacity] duration-150 ease-out data-[ending-style]:scale-95 data-[starting-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0 motion-reduce:transition-none ${surface}`}
          >
            <AlertDialog.Title className={titleClass}>{title}</AlertDialog.Title>
            {children && (
              <AlertDialog.Description render={<div />} className="break-words text-sm text-muted">
                {children}
              </AlertDialog.Description>
            )}
            {error && <div className="mt-2">{error}</div>}
            <div className="mt-4 flex flex-wrap gap-3">
              <AlertDialog.Close className={sheetButton.secondary} disabled={busy}>
                {cancelLabel}
              </AlertDialog.Close>
              <button
                type="button"
                className={destructive ? sheetButton.danger : sheetButton.primary}
                disabled={busy}
                onClick={onConfirm}
              >
                {confirmLabel}
              </button>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Viewport>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
