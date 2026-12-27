import test from 'node:test';
import assert from 'node:assert/strict';
import { strFromU8, unzipSync } from 'fflate';
import { createAccountWorkbook, exportValue } from '../src/services/accountWorkbook.ts';

test('exports Excel worksheets and a full JSON copy of each document', () => {
  const timestamp = { seconds: 123, nanoseconds: 456, toDate() { return new Date(0); } };
  const records = [{ path: 'noteFolders/a', data: { name: '=1+1 & <notes>', createdAt: timestamp } }];
  const files = unzipSync(createAccountWorkbook(records));
  const workbook = strFromU8(files['xl/workbook.xml']);
  const sheet = strFromU8(files['xl/worksheets/sheet1.xml']);
  const raw = strFromU8(files['xl/worksheets/sheet2.xml']);
  assert.match(workbook, /Raw JSON/);
  assert.match(sheet, /=1\+1 &amp; &lt;notes&gt;/);
  assert.doesNotMatch(sheet, /<f[ >]/);
  assert.match(raw, /nanoseconds/);
  assert.deepEqual(exportValue(timestamp), { type: 'timestamp', seconds: 123, nanoseconds: 456 });
});

test('long records are split across raw JSON rows', () => {
  const files = unzipSync(createAccountWorkbook([{ path: 'noteChecklistItems/a', data: { text: 'x'.repeat(40000) } }]));
  const raw = strFromU8(files['xl/worksheets/sheet2.xml']);
  assert.match(raw, /r="4"/);
});
