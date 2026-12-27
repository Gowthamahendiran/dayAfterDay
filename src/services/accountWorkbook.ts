import { strToU8, zipSync } from 'fflate';

export type AccountExportRecord = { path: string; data: Record<string, unknown> };

// Preserve Firestore timestamps (including nanoseconds) in the JSON backup.
export function exportValue(value: unknown): unknown {
  if (typeof value === 'number' && !Number.isFinite(value)) return { type: 'number', value: String(value) };
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return { type: 'date', value: value.toISOString() };
  if (Array.isArray(value)) return value.map(exportValue);
  const obj = value as Record<string, unknown>;
  if (typeof obj.toDate === 'function' && typeof obj.seconds === 'number' && typeof obj.nanoseconds === 'number')
    return { type: 'timestamp', seconds: obj.seconds, nanoseconds: obj.nanoseconds };
  if (typeof obj.path === 'string' && obj.firestore) return { type: 'reference', path: obj.path };
  if (typeof obj.latitude === 'number' && typeof obj.longitude === 'number')
    return { type: 'geopoint', latitude: obj.latitude, longitude: obj.longitude };
  if (typeof obj.toBase64 === 'function') return { type: 'bytes', value: obj.toBase64() };
  return Object.fromEntries(Object.keys(obj).sort().map(key => [key, exportValue(obj[key])]));
}

const escapeXml = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const xml = (body: string) => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + body;
const column = (n: number): string => n < 26 ? String.fromCharCode(65 + n) :
  column(Math.floor(n / 26) - 1) + String.fromCharCode(65 + n % 26);
function sheet(rows: (string | number)[][]) {
  if (rows.length > 1048576 || rows.some(row => row.length > 16384))
    throw new Error('The export exceeds Excel worksheet limits.');
  return xml('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
    rows.map((row, i) => '<row r="' + (i + 1) + '">' + row.map((value, j) => {
      const ref = column(j) + (i + 1);
      return typeof value === 'number' && Number.isFinite(value)
        ? '<c r="' + ref + '"><v>' + value + '</v></c>'
        : '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' +
          escapeXml(String(value)) + '</t></is></c>';
    }).join('') + '</row>').join('') + '</sheetData></worksheet>');
}

export function createAccountWorkbook(records: AccountExportRecord[]): Uint8Array {
  const groups = new Map<string, AccountExportRecord[]>();
  for (const record of records) {
    const group = record.path.split('/')[0];
    const entries = groups.get(group) || [];
    entries.push(record);
    groups.set(group, entries);
  }
  const raw: (string | number)[][] = [['Document path', 'Part', 'JSON']];
  for (const record of records) {
    const json = JSON.stringify(exportValue(record.data)).replace(/[\ufffe\uffff]/g,
      char => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'));
    const chars = Array.from(json);
    for (let i = 0; i < chars.length; i += 15000)
      raw.push([record.path, i / 15000 + 1, chars.slice(i, i + 15000).join('')]);
  }
  const sheets: { name: string; rows: (string | number)[][] }[] = [];
  for (const [name, entries] of groups) {
    const fields = [...new Set(entries.flatMap(entry => Object.keys(entry.data)))].sort();
    const rows: (string | number)[][] = [['Document path', ...fields]];
    for (const entry of entries) rows.push([entry.path, ...fields.map(key => {
      const value = exportValue(entry.data[key]);
      if (typeof value === 'number' && Number.isFinite(value)) return value;
      const text = value == null ? '' : typeof value === 'string' ? value : JSON.stringify(value);
      return Array.from(text).slice(0, 15000).join('');
    })]);
    sheets.push({ name, rows });
  }
  sheets.push({ name: 'Raw JSON', rows: raw });
  const files: Record<string, Uint8Array> = {};
  const put = (path: string, content: string) => { files[path] = strToU8(content); };
  put('[Content_Types].xml', xml('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    sheets.map((_, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) +
      '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('') + '</Types>'));
  put('_rels/.rels', xml('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'));
  put('xl/workbook.xml', xml('<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
    sheets.map((s, i) => '<sheet name="' + escapeXml(s.name.slice(0, 31)) + '" sheetId="' + (i + 1) +
      '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>'));
  put('xl/_rels/workbook.xml.rels', xml('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    sheets.map((_, i) => '<Relationship Id="rId' + (i + 1) +
      '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' +
      (i + 1) + '.xml"/>').join('') + '</Relationships>'));
  sheets.forEach((s, i) => put('xl/worksheets/sheet' + (i + 1) + '.xml', sheet(s.rows)));
  return zipSync(files, { level: 6 });
}
