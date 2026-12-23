const count = new Intl.NumberFormat();
const amount = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 3 });
const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const day = new Intl.DateTimeFormat(undefined, { dateStyle: 'full' });
const time = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' });
const units = ['bytes', 'KB', 'MB', 'GB', 'TB', 'PB'];

export function formatCount(value: number): string {
  return count.format(value);
}

export function plural(value: number, one: string, many: string): string {
  return `${formatCount(value)} ${value === 1 ? one : many}`;
}

/** Counts in 1,024s, so sizes match File Explorer. */
export function formatSize(bytes: number): string {
  if (bytes === 1) return '1 byte';
  let value = bytes;
  let unit = 0;
  // Three digits have no room for "1,023 KB", so that becomes "0.999 MB".
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${unit === 0 ? count.format(value) : amount.format(value)} ${units[unit]}`;
}

export function formatDateTime(milliseconds: number): string {
  return dateTime.format(milliseconds);
}

export function formatDay(milliseconds: number): string {
  return day.format(milliseconds);
}

export function formatTime(milliseconds: number): string {
  return time.format(milliseconds);
}

export function formatDuration(seconds: number): string {
  const whole = Math.round(seconds);
  const parts = [Math.floor(whole / 60) % 60, whole % 60];
  const hours = Math.floor(whole / 3600);
  if (hours > 0) parts.unshift(hours);
  return parts.map((part, i) => (i === 0 ? part : String(part).padStart(2, '0'))).join(':');
}

/** Cuts a long name in the middle, so both its beginning and extension show. */
export function splitName(name: string): [start: string, end: string] {
  const dot = name.lastIndexOf('.');
  const extension = dot > 0 && name.length - dot <= 12 ? name.length - dot : 0;
  const tail = Math.min(extension + 6, Math.floor(name.length / 2));
  return [name.slice(0, name.length - tail), name.slice(name.length - tail)];
}
