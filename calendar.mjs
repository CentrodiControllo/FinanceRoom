const title = 'Finance Room – Promemoria';
const description = 'Hai una scadenza da verificare. Apri Finance Room.';
const stamp = date => date.toISOString().replace(/[-:]|\.\d{3}/g, '');

export async function calendarFile(paymentId, reminder, now = new Date()) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(paymentId)));
  const id = Array.from(hash.slice(0, 16), byte => byte.toString(16).padStart(2, '0')).join('');
  const start = new Date(reminder);
  const end = new Date(start.getTime() + 15 * 60_000);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Finance Room//Promemoria//IT', 'BEGIN:VEVENT',
    'UID:' + id + '@finance-room', 'DTSTAMP:' + stamp(now), 'DTSTART:' + stamp(start), 'DTEND:' + stamp(end),
    'SUMMARY:' + title, 'DESCRIPTION:' + description, 'CLASS:PRIVATE',
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT0S', 'DESCRIPTION:' + title,
    'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
}

export function googleCalendarLink(reminder) {
  const start = new Date(reminder);
  const end = new Date(start.getTime() + 15 * 60_000);
  const url = new URL('https://calendar.google.com/calendar/render');
  url.search = new URLSearchParams({
    action: 'TEMPLATE', text: title, details: description, dates: stamp(start) + '/' + stamp(end)
  });
  return url.href;
}
