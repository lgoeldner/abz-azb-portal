import { useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Check, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { api, ApiError, canEdit, day, json, type Category, type Submission } from './api';
import { PhotoGallery } from './PhotoGallery';
import { Steckbrief } from './Steckbrief';
import { Avatar, btn, Failure, kindLabel, useSession } from './ui';

function ReviewContent({ category, submission }: { category: Category; submission: Submission }) {
  const { title, body, context, tag, attachments } = submission;
  if (category.kind === 'steckbrief')
    return (
      <details className="min-w-0 rounded-2xl border border-line p-3">
        <summary className="cursor-pointer rounded-lg px-2 py-2 font-sans text-sm font-bold text-accent-dark">
          Steckbrief ansehen
        </summary>
        <div className="mt-3 max-h-[34rem] overflow-y-auto" tabIndex={0} role="region" aria-label="Steckbrief">
          <Steckbrief category={category} submission={submission} readOnly />
        </div>
      </details>
    );

  return (
    <div className="grid min-w-0 gap-4 break-words" role="region" aria-label="Beitragsinhalt" tabIndex={0}>
      {category.kind === 'quote' ? (
        <blockquote className="grid min-w-0 gap-2 rounded-2xl bg-soft p-4 sm:p-5">
          <p className="max-h-80 overflow-y-auto whitespace-pre-wrap font-sans text-xl font-semibold leading-snug [overflow-wrap:anywhere]">
            {body || 'Kein Text hinzugefügt.'}
          </p>
          <cite className="max-h-24 overflow-y-auto font-sans text-sm font-semibold not-italic text-muted [overflow-wrap:anywhere]">
            {title}
          </cite>
        </blockquote>
      ) : (
        <>
          {category.kind !== 'photo' && (
            <h3 className="max-h-24 overflow-y-auto font-sans text-xl font-bold [overflow-wrap:anywhere]">{title}</h3>
          )}
          {body && (
            <p className="max-h-80 overflow-y-auto whitespace-pre-wrap text-[15px] leading-relaxed [overflow-wrap:anywhere]">
              {body}
            </p>
          )}
        </>
      )}
      {!!attachments?.length && (
        <div className="max-h-96 min-w-0 overflow-y-auto" tabIndex={0} role="region" aria-label="Fotos">
          <PhotoGallery photos={attachments} />
        </div>
      )}
      {tag && (
        <p className="max-h-24 overflow-y-auto font-sans text-sm text-muted [overflow-wrap:anywhere]">
          <strong>Stichwort</strong> · {tag}
        </p>
      )}
      {context && (
        <div className="min-w-0 border-t border-line pt-3">
          <h4 className="font-sans text-sm">Kontext &amp; Hinweise</h4>
          <p className="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap text-[15px] [overflow-wrap:anywhere]">
            {context}
          </p>
        </div>
      )}
    </div>
  );
}

export function ModerationCard({ category, submission }: { category: Category; submission: Submission }) {
  const { user } = useSession();
  const client = useQueryClient();
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<Error>();
  const canDecide = canEdit(user, category.id) && submission.author_id !== user.id && submission.status === 'pending';

  async function decide(status: 'accepted' | 'rejected') {
    if (!canDecide || inFlight.current || done) return;
    inFlight.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await api('/submissions/' + submission.id + '/status', json('POST', { version: submission.version, status }));
      setDone(true);
      toast.success(status === 'accepted' ? 'Beitrag angenommen.' : 'Beitrag abgelehnt.');
      await client.invalidateQueries();
    } catch (reason) {
      const failure = reason instanceof Error ? reason : new Error('Die Entscheidung konnte nicht gespeichert werden.');
      setError(failure);
      if (failure instanceof ApiError && failure.status === 409) {
        toast.error('Der Beitrag wurde inzwischen geändert. Bitte prüfe die aktuelle Version.');
        await client.invalidateQueries();
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <article className="grid min-w-0 gap-5 rounded-[2rem] bg-white p-5 sm:p-7">
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar user={{ id: submission.author_id, name: submission.author_name }} className="size-10 text-sm" />
          <div className="min-w-0 font-sans">
            <p className="max-h-16 overflow-y-auto font-bold leading-tight [overflow-wrap:anywhere]">
              {submission.author_name}
            </p>
            <time className="text-sm text-muted" dateTime={submission.created_at}>
              {day(submission.created_at)}
            </time>
          </div>
        </div>
        <span className="rounded-full bg-soft px-3 py-1 font-sans text-xs font-bold text-muted">
          {kindLabel[category.kind]}
        </span>
      </header>
      <ReviewContent category={category} submission={submission} />
      {error &&
        (error instanceof ApiError && error.status === 409 ? (
          <p role="alert" className="rounded-xl bg-wait-tint p-3 text-sm text-wait">
            Der Beitrag wurde inzwischen geändert. Bitte prüfe die aktuelle Version.
          </p>
        ) : (
          <Failure error={error} />
        ))}
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 font-sans">
        <Link
          className="inline-flex min-h-11 items-center gap-1 text-sm font-bold text-accent-dark hover:underline"
          to={'/redaktion/beitraege/' + submission.id}
        >
          Details <ArrowUpRight aria-hidden size={16} />
        </Link>
        {canDecide && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={btn.secondary}
              disabled={busy || done}
              onClick={() => void decide('rejected')}
            >
              <X aria-hidden size={17} /> Ablehnen
            </button>
            <button
              type="button"
              className={btn.redaktion}
              disabled={busy || done}
              onClick={() => void decide('accepted')}
            >
              <Check aria-hidden size={17} /> Annehmen
            </button>
          </div>
        )}
      </footer>
    </article>
  );
}
