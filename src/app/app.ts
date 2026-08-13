import { Component, inject, OnInit } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { AppRepository } from './core/repositories/app.repository';
import { SyncService } from './core/sync/sync.service';

@Component({
  selector: 'app-root', imports: [RouterOutlet, RouterLink, RouterLinkActive, MatButtonModule, MatIconModule],
  template: `<header class="app-header"><a class="brand" routerLink="/dashboard"><span class="brand-mark">H</span><span>Helen <b>Class Tracker</b></span></a><nav aria-label="Điều hướng chính"><a routerLink="/dashboard" routerLinkActive="active">Tổng quan</a><a routerLink="/classes" routerLinkActive="active">Lớp học</a><a routerLink="/reports" routerLinkActive="active">Báo cáo</a><a routerLink="/settings/google" routerLinkActive="active">Cài đặt</a></nav><button mat-button class="sync" (click)="sync.retry()"><span class="status-dot"></span>{{ sync.message() }}</button></header><main><router-outlet /></main><nav class="mobile-nav" aria-label="Điều hướng di động"><a routerLink="/dashboard" routerLinkActive="active"><mat-icon>home</mat-icon>Tổng quan</a><a routerLink="/classes" routerLinkActive="active"><mat-icon>school</mat-icon>Lớp</a><a routerLink="/reports" routerLinkActive="active"><mat-icon>bar_chart</mat-icon>Báo cáo</a><a routerLink="/settings/google" routerLinkActive="active"><mat-icon>settings</mat-icon>Cài đặt</a></nav>`,
  styleUrl: './app.scss'
})
export class App implements OnInit { private readonly repository = inject(AppRepository); readonly sync = inject(SyncService); ngOnInit(): void { void Promise.all([this.repository.load(), this.sync.loadConfiguration()]); } }
