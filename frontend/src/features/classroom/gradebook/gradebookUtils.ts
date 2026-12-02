export const WEIGHT_TOTAL_UNITS = 1_000_000;

export function parseWeightUnits(value: string): number | null {
  const clean = value.trim();
  if (!/^(?:100(?:\.0{1,4})?|\d{1,2}(?:\.\d{1,4})?)$/.test(clean)) return null;
  const [whole, fraction = ''] = clean.split('.');
  const units = Number(whole) * 10_000 + Number(fraction.padEnd(4, '0'));
  return units <= WEIGHT_TOTAL_UNITS ? units : null;
}

export function formatWeight(units: number): string {
  return (units / 10_000).toFixed(4);
}

export function formatGrade(earned: number | null, possible: number | null): string {
  if (earned === null) return '—';
  const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
  return `${number.format(earned)} / ${possible === null ? '—' : number.format(possible)}`;
}

export function formatPercentage(value: number | null): string {
  if (value === null) return '—';
  return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value)}%`;
}

export function formatVietnamTime(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(date);
}

export function gradeItemKey(sourceType: string, sourceId: string): string {
  return `${sourceType}:${sourceId}`;
}
