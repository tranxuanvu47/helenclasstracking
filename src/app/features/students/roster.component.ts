import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { AppRepository } from '../../core/repositories/app.repository';
import { Enrollment } from '../../core/models/domain.models';

@Component({
  selector: 'app-roster',
  imports: [RouterLink, FormsModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatSelectModule],
  template: `<section class="page">
    <div class="page-head"><div><p class="eyebrow">{{ classModel()?.code }}</p><h1>Danh sách học sinh</h1>
      <p>Giữ lại lịch sử khi học sinh tạm nghỉ, nghỉ học hoặc chuyển lớp.</p></div>
      <a mat-stroked-button [routerLink]="['/classes', classId]">Về lớp</a></div>
    <div class="roster-layout">
      <form class="form-panel" (ngSubmit)="add()"><h2>Thêm nhanh</h2>
        <mat-form-field><mat-label>Tên học sinh</mat-label><textarea matInput rows="7" [(ngModel)]="names" name="names"
          placeholder="Alex&#10;Anna&#10;Peter"></textarea><mat-hint>Mỗi dòng một học sinh.</mat-hint></mat-form-field>
        <button mat-flat-button type="submit" [disabled]="!names.trim() || saving()">Thêm vào lớp</button>
      </form>
      <div><div class="section-title"><h2>Tất cả học sinh</h2><span>{{ enrollments().length }} hồ sơ</span></div>
        <div class="list">
          @for (item of enrollments(); track item.enrollment.id) {
            <div class="student-row">
              <a [routerLink]="['/classes', classId, 'students', item.student.id]">
                <span class="avatar">{{ initials(item.student.displayName) }}</span><span><b>{{ item.student.displayName }}</b>
                <small>{{ statusLabel(item.enrollment.status) }}</small></span></a>
              <div class="row-actions">
                @if (item.enrollment.status === 'ACTIVE') {
                  <button mat-stroked-button (click)="setStatus(item.enrollment, 'PAUSED')">Tạm nghỉ</button>
                  <button mat-stroked-button (click)="setStatus(item.enrollment, 'LEFT')">Nghỉ học</button>
                } @else {
                  <button mat-stroked-button (click)="setStatus(item.enrollment, 'ACTIVE')">Học lại</button>
                }
                <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>Thêm sang lớp</mat-label>
                  <mat-select #target (selectionChange)="move(item.student.id, $event.value); target.value = null">
                    @for (c of otherClasses(); track c.id) { <mat-option [value]="c.id">{{ c.code }}</mat-option> }
                  </mat-select></mat-form-field>
              </div>
            </div>
          } @empty { <div class="empty small"><p>Chưa có học sinh trong lớp.</p></div> }
        </div>
      </div>
    </div>
  </section>`,
  styles: [`@use '../../shared/page.scss';
    .roster-layout{display:grid;grid-template-columns:minmax(280px,380px) 1fr;gap:28px;align-items:start}
    .avatar{display:grid;place-items:center;width:42px;height:42px;border-radius:50%;background:var(--accent-soft);color:var(--accent-dark);font-weight:800}
    .student-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-bottom:1px solid var(--line)}
    .student-row>a{display:flex;align-items:center;gap:12px;min-width:180px;color:inherit;text-decoration:none}.student-row small{display:block;color:var(--muted);margin-top:4px}
    .row-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.row-actions mat-form-field{width:155px}
    @media(max-width:800px){.roster-layout{grid-template-columns:1fr}.student-row{align-items:flex-start;flex-direction:column}.row-actions{width:100%}}
  `],
})
export class RosterComponent {
  readonly repo = inject(AppRepository);
  private readonly route = inject(ActivatedRoute);
  readonly classId = this.route.snapshot.paramMap.get('classId')!;
  readonly classModel = computed(() => this.repo.classes().find((c) => c.id === this.classId));
  readonly otherClasses = computed(() => this.repo.classes().filter((c) => c.id !== this.classId && c.active));
  readonly enrollments = computed(() => this.repo.enrollments().filter((e) => e.classId === this.classId)
    .map((enrollment) => ({ enrollment, student: this.repo.students().find((s) => s.id === enrollment.studentId)! }))
    .filter((item) => item.student).sort((a,b) => a.student.displayName.localeCompare(b.student.displayName, 'vi')));
  names = '';
  readonly saving = signal(false);
  initials(name: string): string { return name.split(/\s+/).slice(0,2).map((x) => x[0]).join('').toUpperCase(); }
  statusLabel(status: Enrollment['status']): string { return ({ACTIVE:'Đang học', PAUSED:'Tạm nghỉ', LEFT:'Đã nghỉ'})[status]; }
  async add(): Promise<void> { this.saving.set(true); try { await this.repo.addStudents(this.classId, this.names, this.today()); this.names = ''; } finally { this.saving.set(false); } }
  async setStatus(enrollment: Enrollment, status: Enrollment['status']): Promise<void> { await this.repo.updateEnrollment(enrollment.id, status, this.today()); }
  async move(studentId: string, targetClassId: string): Promise<void> { if (targetClassId) await this.repo.enrollExistingStudent(studentId, targetClassId, this.today()); }
  private today(): string { return new Date().toISOString().slice(0,10); }
}
