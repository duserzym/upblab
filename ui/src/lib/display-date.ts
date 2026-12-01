const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Date-only records stay on their recorded day; timestamps use local time. */
export function displayDate(value?: string | null): string {
  if (!value) return 'Not recorded';
  const calendar = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (calendar) {
    const day = new Date(`${value}T00:00:00Z`);
    if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== value) return value;
    return `${Number(calendar[3])} ${months[Number(calendar[2]) - 1]} ${calendar[1]}`;
  }
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return `${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}
