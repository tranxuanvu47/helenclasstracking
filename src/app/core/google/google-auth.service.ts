import { Injectable, signal } from '@angular/core';
import { environment } from '../../../environments/environment';

interface GoogleTokenResponse { access_token?: string; error?: string; }
declare global {
  interface Window {
    google?: { accounts: { oauth2: { initTokenClient(config: { client_id: string; scope: string; callback: (response: GoogleTokenResponse) => void }): { requestAccessToken(): void } } } };
  }
}

@Injectable({ providedIn: 'root' })
export class GoogleAuthService {
  readonly status = signal<'DISCONNECTED' | 'CONNECTING' | 'CONNECTED' | 'ERROR'>('DISCONNECTED');
  readonly error = signal('');
  private accessToken?: string;
  get token(): string | undefined { return this.accessToken; }

  connect(): Promise<string> {
    this.error.set('');
    if (!environment.googleClientId) return this.fail('Chưa cấu hình Google Client ID. Dữ liệu vẫn an toàn trên thiết bị.');
    if (!window.google) return this.fail('Không thể tải Google Identity Services. Kiểm tra kết nối mạng.');
    this.status.set('CONNECTING');
    return new Promise((resolve, reject) => window.google!.accounts.oauth2.initTokenClient({
      client_id: environment.googleClientId,
      scope: 'https://www.googleapis.com/auth/spreadsheets',
      callback: response => {
        if (response.access_token) {
          this.accessToken = response.access_token;
          this.error.set('');
          this.status.set('CONNECTED');
          resolve(response.access_token);
        } else {
          const message = 'Không thể kết nối Google. Bạn có thể thử lại sau.';
          this.error.set(message);
          this.status.set('ERROR');
          reject(new Error(response.error ?? message));
        }
      },
    }).requestAccessToken());
  }
  disconnect(): void { this.accessToken = undefined; this.status.set('DISCONNECTED'); }
  private fail(message: string): Promise<never> { this.error.set(message); this.status.set('ERROR'); return Promise.reject(new Error(message)); }
}
