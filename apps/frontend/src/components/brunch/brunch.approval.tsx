'use client';

import { useCallback, useState } from 'react';
import useSWR from 'swr';
import { useVariables } from '@gitroom/react/helpers/variable.context';

export function BrunchApproval({ token }: { token: string }) {
  const { backendUrl } = useVariables();
  const load = useCallback(async () => {
    const response = await fetch(
      `${backendUrl}/public/brunch/approval/${token}`,
      { cache: 'no-store' }
    );
    if (!response.ok) {
      throw new Error('This approval link is not valid.');
    }
    return response.json();
  }, [backendUrl, token]);
  const { data, error, isLoading, mutate } = useSWR(
    backendUrl ? ['brunch-approval', token] : null,
    load
  );
  const [notes, setNotes] = useState('');
  const [blockKey, setBlockKey] = useState('caption');
  const [direction, setDirection] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const send = async (decision: 'approve' | 'changes' | 'final_confirm') => {
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(
        `${backendUrl}/public/brunch/approval/${token}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            decision,
            notes,
            blockKey,
            visualDirectionId: direction || undefined,
          }),
        }
      );
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMessage(body.message || 'That could not be saved.');
      } else {
        setNotes('');
        setMessage(
          decision === 'final_confirm'
            ? 'Confirmed. Nothing goes live before the scheduled time.'
            : 'Saved.'
        );
        await mutate();
      }
    } finally {
      setBusy(false);
    }
  };

  if (isLoading || !data) {
    return (
      <main className="min-h-screen bg-newBgColor text-newTextColor px-4 py-10">
        <p>{error ? 'This approval link is not valid.' : 'Loading the campaign…'}</p>
      </main>
    );
  }

  const brief = data.brief || {};
  return (
    <main className="min-h-screen bg-newBgColor text-newTextColor px-4 py-8">
      <div className="max-w-[640px] mx-auto flex flex-col gap-4">
        <p className="text-textItemBlur text-sm uppercase tracking-wide">
          {data.restaurantName}
          {data.city ? ` · ${data.city}` : ''}
        </p>
        <h1 className="text-2xl">{data.theme}</h1>
        <p className="text-textItemBlur">
          {data.title} · {String(data.occursOn).slice(0, 10)} · {data.status}
        </p>
        {data.skippedReason && <p>{data.skippedReason}</p>}
        {brief.concept && <p>{brief.concept}</p>}
        {Array.isArray(brief.visualDirections) && (
          <section className="flex flex-col gap-2">
            <h2 className="text-lg">Visual direction</h2>
            {brief.visualDirections.map(
              (item: { id: string; name: string; notes: string }) => (
                <label
                  key={item.id}
                  className="border border-newBorder rounded-lg p-3 flex gap-3"
                >
                  <input
                    type="radio"
                    name="direction"
                    checked={direction === item.id}
                    onChange={() => setDirection(item.id)}
                  />
                  <span>
                    <strong>{item.name}</strong>
                    <span className="block text-textItemBlur">{item.notes}</span>
                  </span>
                </label>
              )
            )}
          </section>
        )}
        {Array.isArray(brief.captions) && (
          <section className="flex flex-col gap-2">
            <h2 className="text-lg">Captions</h2>
            {brief.captions.map((caption: string) => (
              <p key={caption} className="border border-newBorder rounded-lg p-3">
                {caption}
              </p>
            ))}
            {brief.frenchCaption && (
              <p className="border border-newBorder rounded-lg p-3">
                {brief.frenchCaption}
              </p>
            )}
          </section>
        )}
        {Array.isArray(brief.hashtags) && (
          <p className="text-textItemBlur">{brief.hashtags.join(' ')}</p>
        )}
        {Array.isArray(brief.missingPhotos) && brief.missingPhotos.length > 0 && (
          <p>Photos still missing: {brief.missingPhotos.join(', ')}</p>
        )}
        {Array.isArray(data.materials) && data.materials.length > 0 && (
          <section className="grid grid-cols-2 gap-3">
            {data.materials.map(
              (item: { kind: string; path: string; width: number }) => (
                <figure key={item.path} className="flex flex-col gap-1">
                  <img src={item.path} alt={item.kind} className="w-full rounded-lg" />
                  <figcaption className="text-textItemBlur text-sm">
                    {item.kind}
                  </figcaption>
                </figure>
              )
            )}
          </section>
        )}
        <p className="text-sm text-textItemBlur">
          Round {data.revisionRound} of {data.maxRevisions}. Confirm by{' '}
          {String(data.deadline).replace('T', ' ').slice(0, 16)}. Unconfirmed
          work is not posted.
        </p>
        {data.needsSupport && (
          <p>
            The three revision rounds are used. Reply by email if you still want
            changes. You can still approve what is here.
          </p>
        )}
        {data.canRequestChanges && (
          <label className="flex flex-col gap-2">
            Note
            <textarea
              className="bg-input text-inputText border border-newBorder rounded-lg p-3 min-h-[96px]"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
            <select
              className="bg-input text-inputText border border-newBorder rounded-lg p-2"
              value={blockKey}
              onChange={(event) => setBlockKey(event.target.value)}
            >
              <option value="caption">Caption</option>
              <option value="theme">Theme</option>
              <option value="visual">Visual direction</option>
            </select>
          </label>
        )}
        {message && <p>{message}</p>}
        <div className="flex flex-col gap-2">
          {data.canApprove && (
            <button
              type="button"
              disabled={busy}
              className="bg-btnPrimary text-btnText rounded-lg py-3"
              onClick={() => send('approve')}
            >
              Approve the idea
            </button>
          )}
          {data.canFinalConfirm && (
            <button
              type="button"
              disabled={busy}
              className="bg-btnPrimary text-btnText rounded-lg py-3"
              onClick={() => send('final_confirm')}
            >
              Confirm the pictures
            </button>
          )}
          {data.canRequestChanges && (
            <button
              type="button"
              disabled={busy || !notes.trim()}
              className="border border-newBorder rounded-lg py-3"
              onClick={() => send('changes')}
            >
              Request a change
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
