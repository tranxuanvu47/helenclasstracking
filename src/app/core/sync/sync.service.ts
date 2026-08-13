import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { GoogleAuthService } from '../google/google-auth.service';
import { DAILY_HEADERS, GoogleSheetsService } from '../google/google-sheets.service';
import { StoreName } from '../models/domain.models';
import { AppRepository } from '../repositories/app.repository';
import { LocalDatabaseService } from '../storage/local-database.service';

export type SyncState = 'SYNCED' | 'LOCAL_SAVED' | 'SYNCING' | 'AUTH_REQUIRED' | 'FAILED';

@Injectable({ providedIn: 'root' })
export class SyncService {
  private readonly db = inject(LocalDatabaseService);
  private readonly repo = inject(AppRepository);
  private readonly sheets = inject(GoogleSheetsService);
  private readonly auth = inject(GoogleAuthService);
  readonly state = signal<SyncState>('LOCAL_SAVED');
  readonly message = signal('Dữ liệu được lưu an toàn trên thiết bị');
  readonly spreadsheetId = signal<string | null>(null);
  readonly spreadsheetUrl = signal<string | null>(null);
  readonly lastSyncedAt = signal<string | null>(null);
  private running?: Promise<void>;

  async loadConfiguration(): Promise<void> {
    const id = await this.db.getSetting<string>('googleSpreadsheetId');
    this.setSpreadsheet(id ?? null);
    const pending = await this.db.pendingSync();
    this.lastSyncedAt.set((await this.db.getSetting<string>('lastSyncedAt')) ?? null);
    if (pending.length) this.message.set(`${pending.length} thay đổi đang chờ đồng bộ`);
  }

  async initializeAndSync(): Promise<void> {
    if (this.running) return this.running;
    this.running = this.runSync().finally(() => {
      this.running = undefined;
    });
    return this.running;
  }

  async retry(): Promise<void> {
    if (!this.auth.token) {
      const pending = await this.db.pendingSync();
      this.state.set('AUTH_REQUIRED');
      this.message.set(`${pending.length} thay đổi đang chờ. Kết nối Google để đồng bộ.`);
      return;
    }
    await this.initializeAndSync();
  }

  async useSharedSpreadsheet(urlOrId: string): Promise<void> {
    if (!this.auth.token) throw new Error('Cần kết nối Google trước khi chọn spreadsheet.');
    const id = extractSpreadsheetId(urlOrId);
    if (!id) throw new Error('URL Google Sheet không hợp lệ.');
    this.state.set('SYNCING');
    this.message.set('Đang kiểm tra quyền và tải dữ liệu từ Google Sheet…');
    try {
      await this.sheets.getSpreadsheetMetadata(id);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 403) throw new Error('Tài khoản Google này chưa có quyền với Sheet. Hãy Share file cho tài khoản với quyền Editor.');
      if (error instanceof HttpErrorResponse && error.status === 404) throw new Error('Không tìm thấy Google Sheet từ URL đã nhập.');
      throw error;
    }
    let meta;
    try { meta = await this.sheets.readMeta(id); }
    catch { throw new Error('Sheet này chưa phải dữ liệu Helen Class Tracker hoặc thiếu tab _META.'); }
    const snapshot = parseMetaSnapshot(meta.values ?? []);
    if (Object.keys(snapshot).length) await this.repo.mergeSnapshot(snapshot);
    await this.db.putSetting('googleSpreadsheetId', id);
    this.setSpreadsheet(id);
    await this.initializeAndSync();
  }

  async forgetSpreadsheet(): Promise<void> {
    await this.db.removeSetting('googleSpreadsheetId');
    this.setSpreadsheet(null);
  }

  private async runSync(): Promise<void> {
    if (!this.auth.token) {
      this.state.set('AUTH_REQUIRED');
      this.message.set('Cần kết nối Google để đồng bộ');
      return;
    }
    if (!this.repo.loaded()) await this.repo.load();
    this.state.set('SYNCING');
    this.message.set('Đang đồng bộ Google Sheets…');
    try {
      const queuedAtStart = await this.db.pendingSync();
      let id = this.spreadsheetId() ?? (await this.db.getSetting<string>('googleSpreadsheetId'));
      if (!id) {
        id = await this.createAndRememberSpreadsheet('Đang tạo spreadsheet Helen Class Tracker…');
      }
      let metadata;
      try {
        metadata = await this.sheets.getSpreadsheetMetadata(id);
      } catch (error) {
        if (!(error instanceof HttpErrorResponse) || (error.status !== 403 && error.status !== 404))
          throw error;
        id = await this.createAndRememberSpreadsheet(
          'Tài khoản này không có quyền với file cũ. Đang tạo Google Sheet riêng…',
        );
        metadata = await this.sheets.getSpreadsheetMetadata(id);
      }
      await this.sheets.ensureMetaSheet(id, metadata);
      for (const classModel of this.repo.classes()) {
        await this.sheets.ensureClassSheet(id, classModel, metadata);
        metadata = await this.sheets.getSpreadsheetMetadata(id);
        const sheetId = metadata.sheets?.find(
          (sheet) => sheet.properties?.title === classModel.code,
        )?.properties?.sheetId;
        if (sheetId === undefined) throw new Error(`Không tìm thấy tab lớp ${classModel.code}`);
        await this.syncClass(id, classModel.id, classModel.code, sheetId);
      }
      await this.sheets.ensureMetaSheet(id, metadata);
      await this.sheets.writeMeta(id, buildMetaRows(this.repo));
      await Promise.all(
        queuedAtStart.map((item) => this.db.removeQueueItemIfUnchanged(item.id, item.updatedAt)),
      );
      const remaining = await this.db.pendingSync();
      this.repo.pendingCount.set(remaining.length);
      this.state.set(remaining.length ? 'LOCAL_SAVED' : 'SYNCED');
      this.message.set(
        remaining.length
          ? `${remaining.length} thay đổi mới đang chờ đồng bộ`
          : 'Đã đồng bộ Google Sheets',
      );
      if (!remaining.length) {
        const syncedAt = new Date().toISOString();
        await this.db.putSetting('lastSyncedAt', syncedAt);
        this.lastSyncedAt.set(syncedAt);
      }
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 401) {
        this.auth.disconnect();
        this.state.set('AUTH_REQUIRED');
        this.message.set(
          'Phiên Google đã hết hạn. Dữ liệu vẫn an toàn trên thiết bị; hãy kết nối lại.',
        );
      } else if (error instanceof HttpErrorResponse && error.status === 403) {
        this.state.set('FAILED');
        this.message.set(
          'Google từ chối quyền ghi Sheet. Hãy kiểm tra Sheets API và quyền của tài khoản. Dữ liệu local vẫn an toàn.',
        );
      } else {
        this.state.set('FAILED');
        this.message.set(
          'Không thể đồng bộ Google. Dữ liệu vẫn an toàn trên thiết bị; hãy thử lại.',
        );
      }
      throw error;
    }
  }

  private async syncClass(
    spreadsheetId: string,
    classId: string,
    code: string,
    sheetId: number,
  ): Promise<void> {
    await this.sheets.writeDailySheet(
      spreadsheetId,
      code,
      sheetId,
      buildDailySheetRows(this.repo, classId),
    );
  }

  private async createAndRememberSpreadsheet(message: string): Promise<string> {
    this.message.set(message);
    const id = (await this.sheets.createAppSpreadsheet()).spreadsheetId;
    await this.db.putSetting('googleSpreadsheetId', id);
    this.setSpreadsheet(id);
    return id;
  }

  private setSpreadsheet(id: string | null): void {
    this.spreadsheetId.set(id);
    this.spreadsheetUrl.set(id ? `https://docs.google.com/spreadsheets/d/${id}/edit` : null);
  }
}

export function buildMetaRows(repo: AppRepository): unknown[][] {
  const config = {
    schemaVersion: 1,
    spreadsheetTitle: 'Helen Class Tracker',
    updatedAt: new Date().toISOString(),
  };
  return [
    ['section', 'json'],
    ['config', JSON.stringify(config)],
    ['classes', JSON.stringify(repo.classes())],
    ['terms', JSON.stringify(repo.terms())],
    ['students', JSON.stringify(repo.students())],
    ['enrollments', JSON.stringify(repo.enrollments())],
    ['sessions', JSON.stringify(repo.sessions())],
    ['attendance', JSON.stringify(repo.attendance())],
    ['homeworkTasks', JSON.stringify(repo.homeworkTasks())],
    ['homeworkStatus', JSON.stringify(repo.homeworkStatuses())],
    ['assessments', JSON.stringify(repo.assessments())],
    ['assessmentResults', JSON.stringify(repo.assessmentResults())],
    ['notes', JSON.stringify(repo.notes())],
    ['settings', JSON.stringify({ schemaVersion: 1 })],
  ];
}

export function extractSpreadsheetId(value: string): string | null {
  const trimmed = value.trim();
  const fromUrl = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/)?.[1];
  if (fromUrl) return fromUrl;
  return /^[a-zA-Z0-9-_]{20,}$/.test(trimmed) ? trimmed : null;
}

export function parseMetaSnapshot(
  rows: unknown[][],
): Partial<Record<StoreName, Array<{ id: string; updatedAt: string; [key: string]: unknown }>>> {
  const allowed = new Set<StoreName>([
    'classes',
    'terms',
    'students',
    'enrollments',
    'sessions',
    'attendance',
    'homeworkTasks',
    'homeworkStatus',
    'assessments',
    'assessmentResults',
    'notes',
  ]);
  const snapshot: Partial<
    Record<StoreName, Array<{ id: string; updatedAt: string; [key: string]: unknown }>>
  > = {};
  for (const row of rows.slice(1)) {
    const store = row[0];
    if (typeof store !== 'string' || !allowed.has(store as StoreName) || typeof row[1] !== 'string')
      continue;
    try {
      const parsed: unknown = JSON.parse(row[1]);
      if (Array.isArray(parsed))
        snapshot[store as StoreName] = parsed as Array<{
          id: string;
          updatedAt: string;
          [key: string]: unknown;
        }>;
    } catch {
      /* Ignore malformed optional sections and preserve local data. */
    }
  }
  return snapshot;
}

export function buildDailySheetRows(repo: AppRepository, classId: string): unknown[][] {
  const students = new Map(repo.students().map((item) => [item.id, item.displayName]));
  const terms = new Map(repo.terms().map((item) => [item.id, item.name]));
  const names = (ids: string[]): string =>
    ids
      .map((id) => students.get(id) ?? id)
      .sort((a, b) => a.localeCompare(b, 'vi'))
      .join(', ');
  const group = (lines: Array<[string, string]>): string =>
    lines
      .filter(([, value]) => value)
      .map(([label, value]) => `• ${label}: ${value}`)
      .join('\n') || '• Không có';
  const displayDate = (value: string): string => {
    const [year, month, day] = value.split('-');
    return `${day}/${month}/${year}`;
  };
  const scoreCell = (sessionId: string, type: string): string => {
    const assessments = repo
      .assessments()
      .filter((item) => item.sessionId === sessionId && item.type === type);
    if (!assessments.length) return '• Không có';
    return assessments
      .map((assessment) => {
        const results = repo
          .assessmentResults()
          .filter((item) => item.assessmentId === assessment.id);
        const scored = results
          .filter((item) => item.score !== undefined)
          .map(
            (item) =>
              `${students.get(item.studentId) ?? item.studentId}: ${item.score}/${assessment.maxScore}`,
          )
          .join('\n  ');
        const absent = names(
          results.filter((item) => item.status === 'ABSENT').map((item) => item.studentId),
        );
        const notTested = names(
          results.filter((item) => item.status === 'NOT_TESTED').map((item) => item.studentId),
        );
        return [
          `• ${assessment.title}`,
          scored ? `  ${scored}` : '',
          absent ? `  Vắng: ${absent}` : '',
          notTested ? `  Chưa kiểm tra: ${notTested}` : '',
        ]
          .filter(Boolean)
          .join('\n');
      })
      .join('\n');
  };
  const rows = repo
    .sessions()
    .filter((item) => item.classId === classId)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))
    .map((session) => {
      const attendance = repo.attendance().filter((item) => item.sessionId === session.id);
      const attendanceCell = group([
        [
          'Vắng',
          names(
            attendance.filter((item) => item.status === 'ABSENT').map((item) => item.studentId),
          ),
        ],
        [
          'Đi trễ',
          attendance
            .filter((item) => item.status === 'LATE')
            .map(
              (item) =>
                `${students.get(item.studentId) ?? item.studentId}${item.lateMinutes ? ` (${item.lateMinutes} phút)` : ''}`,
            )
            .join(', '),
        ],
        [
          'Về sớm',
          attendance
            .filter((item) => item.status === 'EARLY_LEAVE')
            .map(
              (item) =>
                `${students.get(item.studentId) ?? item.studentId}${item.earlyLeaveMinutes ? ` (${item.earlyLeaveMinutes} phút)` : ''}`,
            )
            .join(', '),
        ],
      ]);
      const tasks = repo.homeworkTasks().filter((item) => item.sessionId === session.id);
      const homeworkCell = tasks.length
        ? tasks
            .map((task) => {
              const statuses = repo.homeworkStatuses().filter((item) => item.taskId === task.id);
              return [
                `• ${task.title}`,
                `  Đã làm: ${names(statuses.filter((item) => item.status === 'COMPLETED' || item.status === 'MADE_UP').map((item) => item.studentId)) || '—'}`,
                `  Chưa làm: ${names(statuses.filter((item) => ['INCOMPLETE', 'NOT_SUBMITTED', 'DID_NOT_BRING', 'MAKEUP_REQUIRED'].includes(item.status)).map((item) => item.studentId)) || '—'}`,
                `  Được miễn: ${names(statuses.filter((item) => item.status === 'EXCUSED').map((item) => item.studentId)) || '—'}`,
              ].join('\n');
            })
            .join('\n')
        : '• Không có';
      const notes =
        repo
          .notes()
          .filter((item) => item.sessionId === session.id)
          .map(
            (item) =>
              `• ${students.get(item.studentId) ?? item.studentId} [${item.category}]: ${item.text}`,
          )
          .join('\n') || '• Không có';
      const otherTypes = ['SPELLING', 'LISTENING', 'READING', 'WRITING', 'SPEAKING', 'OTHER'];
      const other =
        otherTypes
          .map((type) => scoreCell(session.id, type))
          .filter((value) => value !== '• Không có')
          .join('\n') || '• Không có';
      return [
        displayDate(session.date),
        terms.get(session.termId) ?? '',
        session.topic ?? '',
        session.lesson ?? '',
        attendanceCell,
        homeworkCell,
        scoreCell(session.id, 'VOCAB'),
        scoreCell(session.id, 'QUICK_TEST'),
        other,
        notes,
        session.classNote ?? '',
        session.updatedAt,
        session.id,
      ];
    });
  return [DAILY_HEADERS, ...rows];
}
