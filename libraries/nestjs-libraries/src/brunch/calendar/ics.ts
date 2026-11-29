export function campaignsToIcs(
  events: { id: string; occursOn: Date; title: string; theme: string; status: string }[]
) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Postiz//Brunch Pilot//EN',
    'CALSCALE:GREGORIAN',
  ];
  for (const event of events) {
    const stamp = icsDate(event.occursOn);
    lines.push(
      'BEGIN:VEVENT',
      `UID:${event.id}@postiz-brunch`,
      `DTSTAMP:${icsDate(new Date())}`,
      `DTSTART;VALUE=DATE:${stamp.slice(0, 8)}`,
      `SUMMARY:${escapeIcs(event.title)}`,
      `DESCRIPTION:${escapeIcs(`${event.status}: ${event.theme}`)}`,
      'END:VEVENT'
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

function icsDate(date: Date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escapeIcs(value: string) {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}
