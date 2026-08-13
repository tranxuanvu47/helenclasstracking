import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ClassModel, SheetEventRecord } from '../models/domain.models';
import { GoogleAuthService } from './google-auth.service';

export const SHEET_HEADERS = ['recordId','sessionId','date','termId','studentId','studentNameSnapshot','eventType','category','title','status','value','maxValue','minutes','reason','note','relatedRecordId','createdAt','updatedAt','deletedAt'];
export const DAILY_HEADERS = ['Ngày','Khóa học','Chủ đề (tùy chọn)','Bài học','Chuyên cần','Bài tập về nhà','Kiểm tra từ vựng','Quick Test','Bài kiểm tra khác','Ghi chú học sinh','Ghi chú lớp','Cập nhật lúc','sessionId'];

interface SpreadsheetMetadata { sheets?: Array<{ properties?: { sheetId?: number; title?: string; hidden?: boolean } }>; }
interface ValueRange { values?: unknown[][]; }

@Injectable({ providedIn: 'root' })
export class GoogleSheetsService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(GoogleAuthService);
  private readonly base = 'https://sheets.googleapis.com/v4/spreadsheets';

  private headers(): HttpHeaders {
    if (!this.auth.token) throw new Error('Google authorization required');
    return new HttpHeaders({ Authorization: `Bearer ${this.auth.token}` });
  }
  private range(sheet: string, cells: string): string { return `'${sheet.replaceAll("'", "''")}'!${cells}`; }

  createAppSpreadsheet(): Promise<{ spreadsheetId: string }> {
    return firstValueFrom(this.http.post<{ spreadsheetId: string }>(this.base, { properties: { title: 'Helen Class Tracker' }, sheets: [{ properties: { title: '_META' } }] }, { headers: this.headers() }));
  }
  getSpreadsheetMetadata(id: string): Promise<SpreadsheetMetadata> {
    return firstValueFrom(this.http.get<SpreadsheetMetadata>(`${this.base}/${id}?fields=sheets.properties`, { headers: this.headers() }));
  }
  async ensureMetaSheet(id: string, metadata?: SpreadsheetMetadata): Promise<void> {
    const current = metadata ?? await this.getSpreadsheetMetadata(id);
    const meta = current.sheets?.find(sheet => sheet.properties?.title === '_META');
    if (!meta) {
      await this.batchUpdate(id, [{ addSheet: { properties: { title: '_META', hidden: true } } }]);
    } else if (!meta.properties?.hidden && meta.properties?.sheetId !== undefined && current.sheets?.some(sheet => sheet.properties?.title !== '_META' && !sheet.properties?.hidden)) {
      await this.batchUpdate(id, [{ updateSheetProperties: { properties: { sheetId: meta.properties.sheetId, hidden: true }, fields: 'hidden' } }]);
    }
  }
  async ensureClassSheet(spreadsheetId: string, classModel: ClassModel, metadata?: SpreadsheetMetadata): Promise<void> {
    const current = metadata ?? await this.getSpreadsheetMetadata(spreadsheetId);
    if (!current.sheets?.some(sheet => sheet.properties?.title === classModel.code)) {
      await this.batchUpdate(spreadsheetId, [{ addSheet: { properties: { title: classModel.code, gridProperties: { frozenRowCount: 1 } } } }]);
    }
  }
  async writeDailySheet(id: string, code: string, sheetId: number, rows: unknown[][]): Promise<void> {
    await firstValueFrom(this.http.post(`${this.base}/${id}/values:batchClear`, { ranges: [this.range(code, 'A:Z')] }, { headers: this.headers() }));
    await this.batchWrite(id, [{ range: this.range(code, `A1:M${Math.max(1, rows.length)}`), values: rows }]);
    await this.batchUpdate(id, [
      { updateSheetProperties: { properties: { sheetId, gridProperties: { frozenRowCount: 1 } }, fields: 'gridProperties.frozenRowCount' } },
      { repeatCell: { range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: DAILY_HEADERS.length }, cell: { userEnteredFormat: { backgroundColor: { red: 1, green: 0.36, blue: 0 }, textFormat: { foregroundColor: { red: 1, green: 1, blue: 1 }, bold: true, fontFamily: 'Cambria', fontSize: 11 }, horizontalAlignment: 'CENTER', verticalAlignment: 'MIDDLE', wrapStrategy: 'WRAP' } }, fields: 'userEnteredFormat' } },
      { repeatCell: { range: { sheetId, startRowIndex: 1, startColumnIndex: 0, endColumnIndex: DAILY_HEADERS.length }, cell: { userEnteredFormat: { verticalAlignment: 'TOP', wrapStrategy: 'WRAP', textFormat: { fontFamily: 'Cambria', fontSize: 11 } } }, fields: 'userEnteredFormat(verticalAlignment,wrapStrategy,textFormat)' } },
      { autoResizeDimensions: { dimensions: { sheetId, dimension: 'COLUMNS', startIndex: 0, endIndex: 4 } } },
      { updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: 4, endIndex: 11 }, properties: { pixelSize: 240 }, fields: 'pixelSize' } },
      { updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: 11, endIndex: 13 }, properties: { pixelSize: 150 }, fields: 'pixelSize' } },
      { updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: 11, endIndex: 13 }, properties: { hiddenByUser: true }, fields: 'hiddenByUser' } },
      { autoResizeDimensions: { dimensions: { sheetId, dimension: 'ROWS', startIndex: 0, endIndex: Math.max(1, rows.length) } } },
      { setBasicFilter: { filter: { range: { sheetId, startRowIndex: 0, endRowIndex: Math.max(1, rows.length), startColumnIndex: 0, endColumnIndex: 11 } } } },
    ]);
  }
  readMeta(id: string): Promise<ValueRange> {
    return firstValueFrom(this.http.get<ValueRange>(`${this.base}/${id}/values/${encodeURIComponent(this.range('_META', 'A:B'))}`, { headers: this.headers() }));
  }
  writeMeta(id: string, records: unknown[][]): Promise<unknown> {
    return this.batchWrite(id, [{ range: this.range('_META', 'A1:B1000'), values: records }]);
  }
  readClassRecords(id: string, code: string): Promise<ValueRange> {
    return firstValueFrom(this.http.get<ValueRange>(`${this.base}/${id}/values/${encodeURIComponent(this.range(code, 'A:S'))}`, { headers: this.headers() }));
  }
  appendRecords(id: string, code: string, records: SheetEventRecord[]): Promise<unknown> {
    const range = encodeURIComponent(this.range(code, 'A:S'));
    return firstValueFrom(this.http.post(`${this.base}/${id}/values/${range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { values: records.map(recordToRow) }, { headers: this.headers() }));
  }
  updateRecords(id: string, code: string, records: Array<{ row: number; record: SheetEventRecord }>): Promise<unknown> {
    return this.batchWrite(id, records.map(item => ({ range: this.range(code, `A${item.row}:S${item.row}`), values: [recordToRow(item.record)] })));
  }
  batchWrite(id: string, data: unknown[]): Promise<unknown> {
    return firstValueFrom(this.http.post(`${this.base}/${id}/values:batchUpdate`, { valueInputOption: 'RAW', data }, { headers: this.headers() }));
  }
  private batchUpdate(id: string, requests: unknown[]): Promise<unknown> {
    return firstValueFrom(this.http.post(`${this.base}/${id}:batchUpdate`, { requests }, { headers: this.headers() }));
  }
}

export function recordToRow(record: SheetEventRecord): unknown[] {
  return SHEET_HEADERS.map(key => record[key as keyof SheetEventRecord] ?? '');
}
export function buildRecordRowMap(rows: unknown[][]): Map<string, number> {
  const map = new Map<string, number>();
  rows.slice(1).forEach((row, index) => { if (typeof row[0] === 'string') map.set(row[0], index + 2); });
  return map;
}
