'use client';

import { FormEvent, useCallback, useState } from 'react';
import useSWR from 'swr';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { Button } from '@gitroom/react/form/button';

const fieldClass =
  'bg-input text-inputText border border-newBorder rounded-lg px-3 py-2 w-full';

function useBrunchClient() {
  const fetch = useFetch();
  return useSWR('brunch-client', async () => {
    const response = await fetch('/brunch/client');
    if (response.status === 204) {
      return null;
    }
    const body = await response.json();
    return body;
  });
}

function useBrunchPhotos() {
  const fetch = useFetch();
  return useSWR('brunch-photos', async () =>
    (await fetch('/brunch/assets')).json()
  );
}

function useBrunchCampaigns() {
  const fetch = useFetch();
  return useSWR('brunch-campaigns', async () =>
    (await fetch('/brunch/campaigns')).json()
  );
}

function useBrunchCampaign(id: string | null) {
  const fetch = useFetch();
  return useSWR(id ? ['brunch-campaign', id] : null, async () =>
    (await fetch(`/brunch/campaigns/${id}`)).json()
  );
}

function useInstagramChannels() {
  const fetch = useFetch();
  return useSWR('brunch-integrations', async () => {
    const body = await (await fetch('/integrations/list')).json();
    return (body.integrations || []).filter((item: { identifier: string }) =>
      ['instagram', 'instagram-standalone'].includes(item.identifier)
    );
  });
}

function parseNodes(text: string) {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [date, title, theme] = line.split('|').map((part) => part.trim());
      return { date, title, theme };
    })
    .filter((node) => /^\d{4}-\d{2}-\d{2}$/.test(node.date || '') && node.title);
}

export function BrunchPilot() {
  const client = useBrunchClient();
  const photos = useBrunchPhotos();
  const campaigns = useBrunchCampaigns();
  const channels = useInstagramChannels();
  const [selected, setSelected] = useState<string | null>(null);
  const detail = useBrunchCampaign(selected);
  const fetch = useFetch();
  const [notice, setNotice] = useState('');
  const [start, setStart] = useState('2026-09-01');
  const [clock, setClock] = useState('');

  const saveClient = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const response = await fetch('/brunch/client', {
      method: 'PUT',
      body: JSON.stringify({
        name: form.get('name'),
        contactEmail: form.get('contactEmail'),
        city: form.get('city'),
        province: form.get('province'),
        timezoneOffsetMinutes: Number(form.get('timezoneOffsetMinutes') || -300),
        tone: form.get('tone'),
        taboos: form.get('taboos'),
        signatureDishes: String(form.get('signatureDishes') || '')
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
        reservationUrl: form.get('reservationUrl'),
        integrationId: form.get('integrationId') || undefined,
        bilingual: form.get('bilingual') === 'on',
        includeLocalEvents: form.get('includeLocalEvents') === 'on',
        ownNodes: parseNodes(String(form.get('ownNodes') || '')),
        localEvents: parseNodes(String(form.get('localEvents') || '')),
        qcOwner: form.get('qcOwner'),
      }),
    });
    if (!response.ok) {
      setNotice('The restaurant profile could not be saved.');
      return;
    }
    setNotice('Restaurant saved.');
    client.mutate();
  };

  const addPhoto = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const response = await fetch('/brunch/assets', {
      method: 'POST',
      body: JSON.stringify({
        dishName: form.get('dishName'),
        angle: form.get('angle'),
        path: form.get('path'),
        mediaId: form.get('mediaId') || undefined,
      }),
    });
    if (!response.ok) {
      setNotice('The dish photo could not be attached.');
      return;
    }
    event.currentTarget.reset();
    photos.mutate();
  };

  const generate = async () => {
    const response = await fetch('/brunch/plan', {
      method: 'POST',
      body: JSON.stringify({ start }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      setNotice(body.message || 'The plan could not be built.');
      return;
    }
    setNotice(
      `Added ${body.created?.length || 0} occasions. ${
        body.omitted?.length || 0
      } dates were held back (memorial days, weak fits, or the wrong province).`
    );
    campaigns.mutate();
  };

  const run = useCallback(
    async (path: string, success: string) => {
      const response = await fetch(path, { method: 'POST', body: '{}' });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        setNotice(
          Array.isArray(body.message) ? body.message.join(' ') : body.message || 'That step failed.'
        );
        return;
      }
      setNotice(success);
      campaigns.mutate();
      detail.mutate();
    },
    [campaigns, detail, fetch]
  );

  const current = client.data || {};
  return (
    <div className="bg-newBgColorInner p-5 flex flex-1 flex-col gap-6 text-newTextColor">
      <div>
        <h1 className="text-2xl">Brunch calendar</h1>
        <p className="text-textItemBlur mt-1 max-w-[720px]">
          Six months of occasions, a proposal three weeks out, pictures from a
          real dish photo, and an Instagram post one week before the day.
          Nothing is published without a confirmation.
        </p>
      </div>
      {notice && <p className="border border-newBorder rounded-lg p-3">{notice}</p>}

      <form key={current.id || 'new'} onSubmit={saveClient} className="grid gap-3 max-w-[720px]">
        <h2 className="text-lg">Restaurant</h2>
        <input className={fieldClass} name="name" required placeholder="Name" defaultValue={current.name || ''} />
        <input className={fieldClass} name="contactEmail" type="email" required placeholder="Email for the D-21 and D-14 notes" defaultValue={current.contactEmail || ''} />
        <div className="grid grid-cols-2 gap-3">
          <input className={fieldClass} name="city" placeholder="City" defaultValue={current.city || ''} />
          <select className={fieldClass} name="province" defaultValue={current.province || 'ON'}>
            {['AB','BC','MB','NB','NL','NS','NT','NU','ON','PE','QC','SK','YT'].map((code) => (
              <option key={code} value={code}>{code}</option>
            ))}
          </select>
        </div>
        <input className={fieldClass} name="timezoneOffsetMinutes" type="number" placeholder="UTC offset in minutes, Toronto winter is -300" defaultValue={current.timezoneOffsetMinutes ?? -300} />
        <input className={fieldClass} name="tone" placeholder="Tone" defaultValue={current.tone || ''} />
        <input className={fieldClass} name="taboos" placeholder="What the copy must not say" defaultValue={current.taboos || ''} />
        <input className={fieldClass} name="signatureDishes" placeholder="Signature dishes, comma separated" defaultValue={(current.signatureDishes || []).join(', ')} />
        <input className={fieldClass} name="reservationUrl" placeholder="Reservation link" defaultValue={current.reservationUrl || ''} />
        <select className={fieldClass} name="integrationId" defaultValue={current.integrationId || ''}>
          <option value="">Instagram channel (connect one under the calendar first)</option>
          {(channels.data || []).map((item: { id: string; name: string }) => (
            <option key={item.id} value={item.id}>{item.name}</option>
          ))}
        </select>
        <input className={fieldClass} name="qcOwner" placeholder="Who does the 30-second picture check (optional)" defaultValue={current.qcOwner || ''} />
        <label className="flex gap-2 items-center">
          <input type="checkbox" name="bilingual" defaultChecked={!!current.bilingual} />
          French caption as well (off until someone reviews the wording)
        </label>
        <label className="flex gap-2 items-center">
          <input type="checkbox" name="includeLocalEvents" defaultChecked={!!current.includeLocalEvents} />
          Include local events typed below (city festivals are not built in)
        </label>
        <textarea className={fieldClass} name="ownNodes" rows={3} placeholder={'Restaurant dates, one per line: 2026-09-20 | Anniversary | Ten years'} defaultValue={(current.ownNodes || []).map((node: { date: string; title: string; theme?: string }) => [node.date, node.title, node.theme].filter(Boolean).join(' | ')).join('\n')} />
        <textarea className={fieldClass} name="localEvents" rows={2} placeholder={'Local events, same format. Ignored unless the box above is on.'} defaultValue={(current.localEvents || []).map((node: { date: string; title: string; theme?: string }) => [node.date, node.title, node.theme].filter(Boolean).join(' | ')).join('\n')} />
        <Button type="submit">Save restaurant</Button>
      </form>

      <form onSubmit={addPhoto} className="grid gap-3 max-w-[720px]">
        <h2 className="text-lg">Dish photos</h2>
        <p className="text-textItemBlur">
          Upload the photograph in Media first, then paste its URL here. The
          pipeline keeps that photograph; it does not draw a new plate of food.
        </p>
        <input className={fieldClass} name="dishName" required placeholder="Dish name" />
        <select className={fieldClass} name="angle" defaultValue="45">
          <option value="45">45 degrees</option>
          <option value="overhead">Overhead</option>
          <option value="other">Other</option>
        </select>
        <input className={fieldClass} name="path" required placeholder="Media URL" />
        <input className={fieldClass} name="mediaId" placeholder="Media id, if you have it" />
        <Button type="submit">Attach photo</Button>
        <ul className="text-sm text-textItemBlur">
          {(photos.data || []).map((photo: { id: string; dishName: string; angle: string }) => (
            <li key={photo.id}>{photo.dishName} · {photo.angle}</li>
          ))}
        </ul>
      </form>

      <section className="flex flex-col gap-3 max-w-[960px]">
        <h2 className="text-lg">Six-month plan</h2>
        <div className="flex gap-3 flex-wrap items-center">
          <input className={fieldClass + ' max-w-[200px]'} value={start} onChange={(event) => setStart(event.target.value)} />
          <Button type="button" onClick={generate}>Build plan</Button>
          <input className={fieldClass + ' max-w-[220px]'} type="date" value={clock} onChange={(event) => setClock(event.target.value)} />
          <Button
            type="button"
            secondary
            onClick={async () => {
              const response = await fetch('/brunch/tick', {
                method: 'POST',
                body: JSON.stringify(clock ? { now: `${clock}T15:00:00.000Z` } : {}),
              });
              const body = await response.json().catch(() => ({}));
              setNotice(
                body.actions?.length
                  ? `Clock moved: ${body.actions.map((item: { action: string }) => item.action).join(', ')}`
                  : 'Nothing was due.'
              );
              campaigns.mutate();
              detail.mutate();
            }}
          >
            Run due steps
          </Button>
          <Button
            type="button"
            secondary
            onClick={async () => {
              const response = await fetch('/brunch/calendar.ics');
              const text = await response.text();
              const url = URL.createObjectURL(
                new Blob([text], { type: 'text/calendar' })
              );
              const link = document.createElement('a');
              link.href = url;
              link.download = 'brunch.ics';
              link.click();
              URL.revokeObjectURL(url);
            }}
          >
            Download calendar
          </Button>
        </div>
        <div className="border border-newBorder rounded-lg overflow-hidden">
          {(campaigns.data || []).map(
            (item: {
              id: string;
              occursOn: string;
              title: string;
              theme: string;
              status: string;
              materialFormat: string;
            }) => (
              <button
                type="button"
                key={item.id}
                className="grid grid-cols-[140px,1fr,140px] gap-2 w-full text-left px-3 py-2 border-b border-newBorder hover:bg-boxHover"
                onClick={() => setSelected(item.id)}
              >
                <span>{String(item.occursOn).slice(0, 10)}</span>
                <span>
                  {item.title}
                  <span className="block text-textItemBlur text-sm">{item.theme}</span>
                </span>
                <span>{item.status}</span>
              </button>
            )
          )}
          {Array.isArray(campaigns.data) && campaigns.data.length === 0 && (
            <p className="p-3 text-textItemBlur">No occasions yet.</p>
          )}
        </div>
      </section>

      {detail.data && (
        <section className="flex flex-col gap-3 max-w-[720px] border border-newBorder rounded-lg p-4">
          <h2 className="text-lg">{detail.data.theme}</h2>
          <p className="text-textItemBlur">
            {detail.data.status}
            {detail.data.needsSupport ? ' · with email support' : ''}
            {detail.data.pipelineError ? ` · ${detail.data.pipelineError}` : ''}
          </p>
          <p>{detail.data.brief?.concept}</p>
          {detail.data.approvalUrl && (
            <a className="underline break-all" href={detail.data.approvalUrl}>
              {detail.data.approvalUrl}
            </a>
          )}
          <div className="flex flex-wrap gap-2">
            {detail.data.status === 'draft' && (
              <Button type="button" onClick={() => run(`/brunch/campaigns/${detail.data.id}/send`, 'Proposal email queued.')}>
                Send proposal
              </Button>
            )}
            {['approved', 'generating', 'changes_requested'].includes(detail.data.status) && (
              <Button type="button" onClick={() => run(`/brunch/campaigns/${detail.data.id}/pipeline`, 'Pictures rendered.')}>
                Render pictures
              </Button>
            )}
            {detail.data.status === 'generating' && (
              <Button
                type="button"
                onClick={async () => {
                  const response = await fetch(`/brunch/campaigns/${detail.data.id}/qc`, {
                    method: 'POST',
                    body: JSON.stringify({ pass: true, note: 'Dish matches the photograph.' }),
                  });
                  setNotice(response.ok ? 'QC passed. The restaurant can confirm the pictures.' : 'QC could not be saved.');
                  detail.mutate();
                  campaigns.mutate();
                }}
              >
                Pass QC
              </Button>
            )}
            {detail.data.status === 'generating' && (
              <Button
                type="button"
                secondary
                onClick={async () => {
                  await fetch(`/brunch/campaigns/${detail.data.id}/qc`, {
                    method: 'POST',
                    body: JSON.stringify({ pass: false, note: 'Dish did not look like the photograph.' }),
                  });
                  setNotice('QC rejected the pictures.');
                  detail.mutate();
                }}
              >
                Reject QC
              </Button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            {(detail.data.assets || []).map((asset: { id: string; path: string; kind: string }) => (
              <figure key={asset.id}>
                <img src={asset.path} alt={asset.kind} className="w-full rounded-lg" />
                <figcaption className="text-sm text-textItemBlur">{asset.kind}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
