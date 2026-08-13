import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { AppRepository } from '../../core/repositories/app.repository';

@Component({
  selector: 'app-class-detail',
  imports: [RouterLink, FormsModule, MatButtonModule, MatFormFieldModule, MatInputModule],
  template: `<section class="page">
    @if (model(); as c) {
      <div class="page-head"><div><p class="eyebrow">{{ term() }}</p><h1>{{ c.code }} <span class="light">{{ c.name !== c.code ? c.name : '' }}</span></h1>
        <p>{{ c.description || 'Theo dõi chuyên cần, bài tập và tiến bộ của lớp.' }}</p></div>
        <div class="actions"><a mat-stroked-button [routerLink]="['students']">Danh sách học sinh</a><a mat-flat-button [routerLink]="['session', today]">Mở buổi hôm nay</a></div></div>
      <div class="kpi-grid">@for (k of kpis(); track k.label) { <div><span>{{ k.label }}</span><b>{{ k.value }}</b><small>{{ k.note }}</small></div> }</div>

      <div class="section-title"><h2>Khóa học</h2><span>Chủ đề là tùy chọn</span></div>
      <div class="form-panel course-form">
        <mat-form-field><mat-label>Tên khóa học mới</mat-label><input matInput [(ngModel)]="courseName" placeholder="Mover 2" /></mat-form-field>
        <mat-form-field><mat-label>Chủ đề / cấp độ (không bắt buộc)</mat-label><input matInput [(ngModel)]="courseLevel" /></mat-form-field>
        <mat-form-field><mat-label>Ngày bắt đầu</mat-label><input matInput type="date" [(ngModel)]="courseStart" /></mat-form-field>
        <button mat-flat-button (click)="addCourse()" [disabled]="!courseName.trim() || saving()">Tạo khóa học</button>
      </div>
      <div class="course-history">@for (course of courses(); track course.id) { <span [class.active]="course.active"><b>{{ course.name }}</b> · {{ course.startDate }} @if(course.level){ · {{ course.level }} }</span> }</div>

      <div class="section-title"><h2>Học sinh</h2><a [routerLink]="['students']">Quản lý danh sách</a></div>
      <div class="student-table"><div class="row header"><span>Học sinh</span><span>Chuyên cần</span><span>Bài đang chờ</span><span></span></div>
        @for (student of repo.roster(c.id); track student.id) {
          <a class="row" [routerLink]="['students', student.id]"><span><i>{{ initials(student.displayName) }}</i><b>{{ student.displayName }}</b></span>
            <span>{{ attendanceFor(student.id) }}%</span><span>{{ pendingFor(student.id) }}</span><span>›</span></a>
        } @empty { <div class="empty small"><h2>Danh sách đang trống</h2><a mat-flat-button [routerLink]="['students']">Thêm học sinh</a></div> }
      </div>
    } @else { <div class="skeleton">Đang tải lớp học…</div> }
  </section>`,
  styles: [`@use '../../shared/page.scss';
    .course-form{display:grid;grid-template-columns:1.2fr 1.2fr 1fr auto;gap:12px;align-items:start;margin-bottom:12px}
    .course-history{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:28px}.course-history span{padding:8px 12px;border:1px solid var(--line);border-radius:999px;color:var(--muted)}.course-history .active{background:var(--accent-soft);border-color:var(--accent);color:var(--accent-dark)}
    @media(max-width:800px){.course-form{grid-template-columns:1fr}}
  `],
})
export class ClassDetailComponent {
  readonly repo = inject(AppRepository);
  private readonly route = inject(ActivatedRoute);
  readonly id = this.route.snapshot.paramMap.get('classId')!;
  readonly today = new Date().toISOString().slice(0, 10);
  readonly model = computed(() => this.repo.classes().find((c) => c.id === this.id));
  readonly courses = computed(() => this.repo.terms().filter((t) => t.classId === this.id).sort((a,b) => b.startDate.localeCompare(a.startDate)));
  readonly term = computed(() => this.courses().find((t) => t.active)?.name ?? 'Chưa có khóa học');
  courseName = ''; courseLevel = ''; courseStart = this.today;
  readonly saving = signal(false);
  readonly kpis = computed(() => [
    { label: 'Học sinh', value: this.repo.roster(this.id).length, note: 'đang học' },
    { label: 'Buổi học', value: this.repo.sessions().filter((s) => s.classId === this.id).length, note: 'đã ghi nhận' },
    { label: 'Chuyên cần', value: `${this.classAttendance()}%`, note: 'đi trễ vẫn tính có mặt' },
    { label: 'Bài đang chờ', value: this.repo.pendingHomework(this.id, '9999-12-31').length, note: 'cần bổ sung' },
  ]);
  initials(name: string): string { return name.split(/\s+/).slice(0,2).map((x) => x[0]).join('').toUpperCase(); }
  pendingFor(id: string): number { return this.repo.pendingHomework(this.id, '9999-12-31').filter((x) => x.student.id === id).length; }
  attendanceFor(studentId: string): number {
    const sessions = this.repo.sessions().filter((s) => s.classId === this.id);
    if (!sessions.length) return 100;
    const ids = new Set(sessions.map((s) => s.id));
    const absent = this.repo.attendance().filter((a) => ids.has(a.sessionId) && a.studentId === studentId && a.status === 'ABSENT').length;
    return Math.round(((sessions.length - absent) / sessions.length) * 100);
  }
  classAttendance(): number { const students = this.repo.roster(this.id); return students.length ? Math.round(students.reduce((n,s) => n + this.attendanceFor(s.id), 0) / students.length) : 0; }
  async addCourse(): Promise<void> { if (!this.courseName.trim()) return; this.saving.set(true); try { await this.repo.createCourse(this.id, { name: this.courseName, level: this.courseLevel || undefined, startDate: this.courseStart }); this.courseName=''; this.courseLevel=''; } finally { this.saving.set(false); } }
}
