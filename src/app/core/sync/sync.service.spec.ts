import { describe, expect, it } from 'vitest';
import { extractSpreadsheetId, parseMetaSnapshot } from './sync.service';

describe('shared Google Sheet configuration', () => {
  it('extracts the spreadsheet id from URL or accepts a raw id', () => {
    const id = '1AbCdEfGhIjKlMnOpQrStUvWxYz123456';
    expect(extractSpreadsheetId(`https://docs.google.com/spreadsheets/d/${id}/edit#gid=0`)).toBe(id);
    expect(extractSpreadsheetId(id)).toBe(id);
    expect(extractSpreadsheetId('not a sheet')).toBeNull();
  });

  it('parses full application sections from _META and ignores malformed data', () => {
    const snapshot = parseMetaSnapshot([
      ['section', 'json'],
      ['classes', JSON.stringify([{ id: 'class-1', updatedAt: '2026-08-13' }])],
      ['sessions', JSON.stringify([{ id: 'session-1', updatedAt: '2026-08-13' }])],
      ['attendance', '{broken'],
      ['unknown', '[]'],
    ]);
    expect(snapshot.classes).toHaveLength(1);
    expect(snapshot.sessions?.[0].id).toBe('session-1');
    expect(snapshot.attendance).toBeUndefined();
  });
});
