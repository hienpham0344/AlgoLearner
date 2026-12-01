import type { AdminExportFormat, AdminReportColumn } from '../types/admin';

const vnDateTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function getVnDateTime(iso: string | null | undefined) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?Z$/.test(iso)) return null;

  const date = new Date(iso);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== iso.slice(0, 10)) return null;

  const parts = new Map(vnDateTime.formatToParts(date).map(({ type, value }) => [type, value]));
  return {
    date: `${parts.get('day')}/${parts.get('month')}/${parts.get('year')?.padStart(4, '0')}`,
    time: `${parts.get('hour')}:${parts.get('minute')}`,
  };
}

export function formatUtcToVn(iso: string | null | undefined): string {
  const parts = getVnDateTime(iso);
  return parts ? `${parts.date} ${parts.time}` : '—';
}

export function formatVnDateOnly(iso: string | null | undefined): string {
  return getVnDateTime(iso)?.date ?? '—';
}

export function formatVnTimeShort(iso: string | null | undefined): string {
  return getVnDateTime(iso)?.time ?? '—';
}

export function vnDateToUtcRange(fromDate?: string | null, toDate?: string | null) {
  function toBoundary(date: string | null | undefined, time: string): string | null {
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;

    const check = new Date(`${date}T00:00:00.000Z`);
    if (!Number.isFinite(check.getTime()) || check.toISOString().slice(0, 10) !== date) return null;

    return new Date(`${date}T${time}+07:00`).toISOString();
  }

  return {
    fromUtc: toBoundary(fromDate, '00:00:00.000'),
    toUtc: toBoundary(toDate, '23:59:59.999'),
  };
}

export function formatBytesToMb(bytes: number, decimals = 2): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  const precision = Number.isFinite(decimals) ? Math.max(0, Math.min(20, Math.trunc(decimals))) : 2;
  const rounded = Number((bytes / (1024 * 1024)).toFixed(precision));
  return `${rounded} MB`;
}

export const SENSITIVE_EXPORT_KEY_PATTERN = /password|otp|token|secret|credential/i;

export function sanitizeExportRow<T extends Record<string, unknown>>(row: T): Record<string, unknown> {
  const ancestors = new WeakSet<object>();

  function sanitizeValue(value: unknown): unknown {
    if (typeof value === 'bigint') return String(value);
    if (typeof value === 'function' || typeof value === 'symbol') return null;
    if (typeof value !== 'object' || value === null) return value;
    if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.toISOString() : null;
    if (ancestors.has(value)) return null;

    ancestors.add(value);
    const clean = Array.isArray(value) ? value.map(sanitizeValue) : sanitizeObject(Object.entries(value));
    ancestors.delete(value);
    return clean;
  }

  function sanitizeObject(entries: [string, unknown][]): Record<string, unknown> {
    return Object.fromEntries(entries
      .filter(([key]) => !SENSITIVE_EXPORT_KEY_PATTERN.test(key))
      .map(([key, value]) => [key, sanitizeValue(value)]));
  }

  ancestors.add(row);
  return sanitizeObject(Object.entries(row));
}

type ExportHeaders = readonly (string | AdminReportColumn)[];
type ExportRows = readonly (Record<string, unknown> | readonly unknown[])[];

function isArrayRow(row: ExportRows[number]): row is readonly unknown[] {
  return Array.isArray(row);
}

function prepareDataset(headers: ExportHeaders, rows: ExportRows) {
  const columns = headers
    .map((header, index) => ({ ...(typeof header === 'string' ? { key: header, label: header } : header), index }))
    .filter(({ key, label }) => !SENSITIVE_EXPORT_KEY_PATTERN.test(key) && !SENSITIVE_EXPORT_KEY_PATTERN.test(label));

  return {
    labels: columns.map(({ label }) => label),
    values: rows.map((row) => {
      const arrayRow = isArrayRow(row);
      const clean = sanitizeExportRow(arrayRow ? { ...row } : row);
      return columns.map(({ key, index }) => {
        const property = arrayRow ? String(index) : key;
        return Object.prototype.hasOwnProperty.call(clean, property) ? clean[property] : null;
      });
    }),
  };
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

export function buildCsvContent(headers: ExportHeaders, rows: ExportRows): string {
  const { labels, values } = prepareDataset(headers, rows);

  function escapeCsv(value: unknown): string {
    const text = cellText(value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  return '\uFEFF' + [labels, ...values].map((row) => row.map(escapeCsv).join(',')).join('\r\n');
}

function xmlCharacters(text: string): string {
  return text.replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '');
}

function escapeXml(text: string): string {
  return xmlCharacters(text)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;').replace(/\r/g, '&#13;');
}

export function buildExcelSpreadsheetXml(sheetName: string, headers: ExportHeaders, rows: ExportRows): string {
  const { labels, values } = prepareDataset(headers, rows);
  const safeName = xmlCharacters(sheetName).replace(/[\[\]:*?/\\\t\r\n]/g, '')
    .trim().slice(0, 31).replace(/^[\s']+|[\s']+$/g, '') || 'Report';

  function makeCell(value: unknown): string {
    if (value === null || value === undefined) return '<Cell/>';
    if (typeof value === 'boolean') return `<Cell><Data ss:Type="Boolean">${Number(value)}</Data></Cell>`;
    const type = typeof value === 'number' && Number.isFinite(value) ? 'Number' : 'String';
    return `<Cell><Data ss:Type="${type}">${escapeXml(cellText(value))}</Data></Cell>`;
  }

  const tableRows = [labels, ...values].map((row) => `<Row>${row.map(makeCell).join('')}</Row>`).join('\n');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<?mso-application progid="Excel.Sheet"?>',
    '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">',
    `<Worksheet ss:Name="${escapeXml(safeName)}"><Table>`,
    tableRows,
    '</Table></Worksheet>',
    '</Workbook>',
  ].join('\n');
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !document.body ||
      typeof URL.createObjectURL !== 'function' || typeof Blob === 'undefined') return false;

  const anchor = document.createElement('a');
  let url: string | undefined;
  try {
    url = URL.createObjectURL(new Blob([content], { type: mimeType }));
    anchor.href = url;
    anchor.download = filename;
    anchor.hidden = true;
    document.body.append(anchor);
    anchor.click();
    return true;
  } catch {
    return false;
  } finally {
    anchor.remove();
    if (url) {
      const downloadUrl = url;
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0);
    }
  }
}

interface ExportAdminDatasetOptions {
  format: AdminExportFormat;
  filename: string;
  sheetName?: string;
  headers: ExportHeaders;
  rows: ExportRows;
}

export function exportAdminDataset({ format, filename, sheetName, headers, rows }: ExportAdminDatasetOptions) {
  const basename = filename.trim().replace(/\.(?:csv|xlsx?)$/i, '') || 'admin-report';
  const isCsv = format === 'csv';
  const exportFilename = `${basename}.${isCsv ? 'csv' : 'xls'}`;
  const content = isCsv ? buildCsvContent(headers, rows) : buildExcelSpreadsheetXml(sheetName ?? basename, headers, rows);
  const mimeType = isCsv ? 'text/csv;charset=utf-8' : 'application/vnd.ms-excel;charset=utf-8';
  return {
    filename: exportFilename,
    content,
    mimeType,
    rowCount: rows.length,
    downloaded: triggerFileDownload(exportFilename, content, mimeType),
  };
}
