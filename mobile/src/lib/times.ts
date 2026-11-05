// Small helpers for clock times. The database stores times of day as text
// like "08:00:00" (Postgres `time`, no date, no timezone — always the
// household's own local time).

// "08:00:00" or "8:00" -> "8:00 AM"
export function formatTime(value: string) {
  const [hourText, minuteText = '00'] = value.split(':');
  const hour = Number(hourText);
  const suffix = hour < 12 ? 'AM' : 'PM';
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${hour12}:${minuteText.padStart(2, '0')} ${suffix}`;
}

// "13:30:00" -> a Date today at 13:30 (what the time picker wants).
export function timeToDate(value: string) {
  const [hourText, minuteText = '0'] = value.split(':');
  const date = new Date();
  date.setHours(Number(hourText), Number(minuteText), 0, 0);
  return date;
}

// A Date from the time picker -> "13:30:00" (what the database wants).
export function dateToTime(date: Date) {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}:00`;
}

// Sorts "HH:MM:SS" strings from earliest to latest (they sort as text).
export function sortTimes(values: string[]) {
  return [...values].sort();
}
