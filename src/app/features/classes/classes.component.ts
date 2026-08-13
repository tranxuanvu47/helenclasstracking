import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ReactiveFormsModule, FormControl, FormGroup, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { AppRepository } from '../../core/repositories/app.repository';

@Component({
  selector: 'app-classes',
  imports: [RouterLink, ReactiveFormsModule, MatButtonModule, MatFormFieldModule, MatInputModule],
  template: `<section class="page">
    <div class="page-head">
      <div>
        <p class="eyebrow">Quản lý</p>
        <h1>Lớp học</h1>
        <p>Tạo lớp cùng khóa học đầu tiên, rồi thêm học sinh từ roster.</p>
      </div>
      <button mat-flat-button (click)="showForm.set(!showForm())">
        {{ showForm() ? 'Đóng' : 'Tạo lớp mới' }}
      </button>
    </div>
    @if (showForm()) {
      <form class="form-panel" [formGroup]="form" (ngSubmit)="create()">
        <h2>Thông tin lớp</h2>
        <div class="form-grid">
          <mat-form-field
            ><mat-label>Mã lớp</mat-label
            ><input matInput formControlName="code" placeholder="MS1" /></mat-form-field
          ><mat-form-field
            ><mat-label>Tên hiển thị</mat-label
            ><input matInput formControlName="name" /></mat-form-field
          ><mat-form-field
            ><mat-label>Khóa học đầu tiên</mat-label
            ><input matInput formControlName="termName" placeholder="Movers 1" /></mat-form-field
          ><mat-form-field
            ><mat-label>Trình độ</mat-label
            ><input matInput formControlName="level" /></mat-form-field
          ><mat-form-field
            ><mat-label>Ngày bắt đầu</mat-label
            ><input matInput type="date" formControlName="startDate" /></mat-form-field
          ><mat-form-field
            ><mat-label>Mô tả</mat-label><input matInput formControlName="description"
          /></mat-form-field>
        </div>
        @if (error()) {
          <p class="error" role="alert">{{ error() }}</p>
        }
        <button mat-flat-button type="submit" [disabled]="form.invalid || saving()">
          {{ saving() ? 'Đang tạo…' : 'Tạo lớp và khóa học' }}
        </button>
      </form>
    }
    <div class="list">
      @for (item of repo.activeClasses(); track item.id) {
        <a [routerLink]="['/classes', item.id]"
          ><span class="code">{{ item.code }}</span
          ><span
            ><b>{{ item.name }}</b
            ><small>{{ repo.roster(item.id).length }} học sinh · {{ term(item.id) }}</small></span
          ><span class="arrow">›</span></a
        >
      } @empty {
        <div class="empty small">
          <h2>Chưa có lớp học</h2>
          <p>Dùng nút “Tạo lớp mới” để bắt đầu.</p>
        </div>
      }
    </div>
  </section>`,
  styleUrl: '../../shared/page.scss',
})
export class ClassesComponent {
  readonly repo = inject(AppRepository);
  private router = inject(Router);
  readonly showForm = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly form = new FormGroup({
    code: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    name: new FormControl('', { nonNullable: true }),
    description: new FormControl('', { nonNullable: true }),
    termName: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    level: new FormControl('', { nonNullable: true }),
    startDate: new FormControl(new Date().toISOString().slice(0, 10), {
      nonNullable: true,
      validators: [Validators.required],
    }),
  });
  term(id: string) {
    return this.repo.terms().find((t) => t.classId === id && t.active)?.name ?? 'Chưa có khóa học';
  }
  async create() {
    if (this.form.invalid) return;
    this.saving.set(true);
    this.error.set('');
    try {
      const c = await this.repo.createClass(this.form.getRawValue());
      await this.router.navigate(['/classes', c.id]);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Không thể tạo lớp.');
    } finally {
      this.saving.set(false);
    }
  }
}
