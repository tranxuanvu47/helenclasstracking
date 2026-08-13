import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { provideRouter } from '@angular/router';
import { AppRepository } from './core/repositories/app.repository';
import { SyncService } from './core/sync/sync.service';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App], providers: [provideRouter([]), { provide: AppRepository, useValue: { load: () => Promise.resolve() } }, { provide: SyncService, useValue: { message: () => 'Đã lưu', retry: () => Promise.resolve(), loadConfiguration: () => Promise.resolve() } }],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should render the product name', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.brand')?.textContent).toContain('Helen Class Tracker');
  });
});
