import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { FormsModule } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { GoogleAuthService } from '../../core/google/google-auth.service';
import { LocalDatabaseService } from '../../core/storage/local-database.service';
import { SyncService } from '../../core/sync/sync.service';
import { AppRepository } from '../../core/repositories/app.repository';
import { StoreName } from '../../core/models/domain.models';

@Component({
  selector: 'app-settings',
  imports: [MatButtonModule, FormsModule, MatFormFieldModule, MatInputModule],
  template: `<section class="page">
    <div class="page-head">
      <div>
        <p class="eyebrow">Cài đặt</p>
        <h1>Dữ liệu và Google</h1>
        <p>Ứng dụng luôn lưu trên thiết bị trước, sau đó mới đồng bộ Google Sheets.</p>
      </div>
    </div>
    <div class="settings-grid">
      <article>
        <span class="state" [class.connected]="auth.status() === 'CONNECTED'">{{
          statusLabel()
        }}</span>
        <h2>Google Sheets</h2>
        <p>{{ sync.message() }}</p>
        @if (sync.lastSyncedAt(); as lastSync) { <small>Lần đồng bộ gần nhất: {{ formatDate(lastSync) }}</small> }
        <mat-form-field appearance="outline">
          <mat-label>URL Google Sheet dùng chung (tùy chọn)</mat-label>
          <input matInput [ngModel]="sheetUrl" (ngModelChange)="updateSheetUrl($event)" placeholder="https://docs.google.com/spreadsheets/d/.../edit" />
          <mat-hint>Dán URL để dùng dữ liệu có sẵn. Để trống để tạo Sheet mới.</mat-hint>
        </mat-form-field>
        @if (auth.error()) {
          <p class="error" role="alert">{{ auth.error() }}</p>
        }
        @if (connectionError()) {
          <p class="error" role="alert">{{ connectionError() }}</p>
        }
        <div class="actions">
          <button mat-flat-button (click)="connectAndSync()" [disabled]="busy()">
            {{
              busy()
                ? 'Đang xử lý…'
                : auth.status() === 'CONNECTED'
                  ? 'Đồng bộ ngay'
                  : 'Kết nối và đồng bộ'
            }}
          </button>
          @if (sync.spreadsheetUrl(); as url) {
            <a mat-stroked-button [href]="url" target="_blank" rel="noopener">Mở Google Sheet</a>
          }
        </div>
      </article>
      <article>
        <span class="state local">Local-first</span>
        <h2>Dữ liệu trên thiết bị</h2>
        <p>
          Classes, roster, sessions, điểm và sync queue nằm trong IndexedDB. Khi Google lỗi, dữ liệu
          local và queue không bị xóa.
        </p>
        <button mat-stroked-button (click)="downloadBackup()">Tải bản sao JSON</button>
        <input #backupFile hidden type="file" accept="application/json,.json" (change)="restoreBackup($event)" />
        <button mat-stroked-button (click)="backupFile.click()">Khôi phục bản sao</button>
        @if (backupMessage()) { <p class="backup-message">{{ backupMessage() }}</p> }
      </article>
      <article>
        <span class="state">Schema v1</span>
        <h2>Cấu trúc spreadsheet</h2>
        <p>
          Một tab <code>_META</code> ẩn và một tab cho mỗi mã lớp. Bản ghi được cập nhật theo UUID,
          không phụ thuộc số dòng.
        </p>
      </article>
    </div>
    <div class="setup">
      <h2>Thiết lập lần đầu</h2>
      <ol>
        <li>Bật Google Sheets API trong Google Cloud.</li>
        <li>Tạo OAuth Web Client và thêm origin của ứng dụng.</li>
        <li>Điền Client ID công khai trong environment.</li>
        <li>Nhấn “Kết nối và đồng bộ”; app sẽ tự tạo Helen Class Tracker.</li>
      </ol>
    </div>
  </section>`,
  styles: [
    `
      @use '../../shared/page.scss';
      .settings-grid {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 16px;
      }
      .settings-grid article,
      .setup {
        background: white;
        border: 1px solid var(--line);
        padding: 24px;
        border-radius: 16px;
      }
      .settings-grid p {
        min-height: 76px;
      }
      .state {
        display: inline-block;
        padding: 5px 9px;
        border-radius: 7px;
        background: #f2f3f2;
        color: var(--muted);
        font-size: 11px;
        font-weight: 800;
        margin-bottom: 18px;
      }
      .state.connected,
      .state.local {
        background: var(--accent-soft);
        color: var(--accent-dark);
      }
      .error {
        color: var(--danger);
        min-height: auto !important;
      }
      .actions {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
      }
      mat-form-field {
        margin: 4px 0 14px;
      }
      .setup {
        margin-top: 24px;
      }
      .setup li {
        padding: 6px;
        color: var(--muted);
      }
      @media (max-width: 850px) {
        .settings-grid {
          grid-template-columns: 1fr;
        }
        .settings-grid p {
          min-height: auto;
        }
      }
    `,
  ],
})
export class SettingsComponent {
  readonly auth = inject(GoogleAuthService);
  readonly sync = inject(SyncService);
  private readonly db = inject(LocalDatabaseService);
  private readonly repo = inject(AppRepository);
  readonly busy = signal(false);
  readonly connectionError = signal('');
  readonly backupMessage = signal('');
  sheetUrl = readStoredSheetUrl();

  statusLabel(): string {
    return {
      DISCONNECTED: 'Chưa kết nối',
      CONNECTING: 'Đang kết nối',
      CONNECTED: 'Đã kết nối',
      ERROR: 'Cần kiểm tra',
    }[this.auth.status()];
  }
  async connectAndSync(): Promise<void> {
    this.busy.set(true);
    this.connectionError.set('');
    try {
      if (this.auth.status() !== 'CONNECTED') {
        await this.loadGoogleLibrary();
        await this.auth.connect();
      }
      if (this.sheetUrl.trim()) await this.sync.useSharedSpreadsheet(this.sheetUrl);
      else await this.sync.initializeAndSync();
    } catch (error) {
      this.connectionError.set(
        error instanceof Error
          ? error.message
          : 'Không thể sử dụng Google Sheet này. Hãy kiểm tra URL và quyền truy cập.',
      );
    } finally {
      this.busy.set(false);
    }
  }
  updateSheetUrl(value: string): void {
    this.sheetUrl = value;
    const trimmed = value.trim();
    if (trimmed) localStorage.setItem(SHARED_SHEET_URL_KEY, trimmed);
    else {
      localStorage.removeItem(SHARED_SHEET_URL_KEY);
      void this.sync.forgetSpreadsheet();
    }
  }
  private async loadGoogleLibrary(): Promise<void> {
    if (window.google) return;
    const existing = document.querySelector<HTMLScriptElement>('script[data-google]');
    if (existing) {
      await new Promise<void>((resolve, reject) => {
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener('error', () => reject(), { once: true });
      });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.dataset['google'] = 'true';
    document.head.appendChild(script);
    await new Promise<void>((resolve, reject) => {
      script.onload = () => resolve();
      script.onerror = () => reject();
    });
  }
  async downloadBackup(): Promise<void> {
    const stores = [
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
    ] as const;
    const entries = await Promise.all(
      stores.map(async (store) => [store, await this.db.getAll(store)]),
    );
    const blob = new Blob([JSON.stringify(Object.fromEntries(entries), null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `helen-backup-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }
  async restoreBackup(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.backupMessage.set('Đang đọc bản sao…');
    try {
      const parsed = JSON.parse(await file.text()) as Partial<Record<StoreName, Array<{ id: string; updatedAt: string; [key: string]: unknown }>>>;
      if (!parsed.classes || !parsed.students) throw new Error('File không đúng cấu trúc bản sao Helen Class Tracker.');
      await this.repo.mergeSnapshot(parsed);
      this.backupMessage.set('Đã khôi phục và gộp dữ liệu. Bản ghi mới hơn được giữ lại.');
    } catch (error) {
      this.backupMessage.set(error instanceof Error ? error.message : 'Không thể đọc file bản sao.');
    } finally { input.value = ''; }
  }
  formatDate(value: string): string { return new Date(value).toLocaleString('vi-VN'); }
}

const SHARED_SHEET_URL_KEY = 'helen-class-tracker:google-sheet-url';
function readStoredSheetUrl(): string {
  try { return localStorage.getItem(SHARED_SHEET_URL_KEY) ?? ''; }
  catch { return ''; }
}
