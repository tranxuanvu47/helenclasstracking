import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { AppRepository } from '../../core/repositories/app.repository';
import {
  calculateAttendanceRate,
  calculateAverageScore,
  calculateHomeworkCompletionRate,
} from '../../core/utils/calculations';
@Component({
  selector: 'app-student-profile',
  imports: [RouterLink, DatePipe, FormsModule, MatButtonModule, MatFormFieldModule, MatInputModule],
  template: `<section class="page">
    @if (student(); as s) {
      <div class="page-head">
        <div>
          <p class="eyebrow">Hồ sơ học sinh</p>
          <h1>{{ s.displayName }}</h1>
          <p>
            {{ classModel()?.code }} · {{ term() }}
            @if (s.aliases.length) {
              · Tên cũ: {{ s.aliases.join(', ') }}
            }
          </p>
        </div>
        <a mat-stroked-button [routerLink]="['/classes', classId]">Về lớp</a>
      </div>
      <div class="kpi-grid">
        @for (k of kpis(); track k.label) {
          <div>
            <span>{{ k.label }}</span
            ><b>{{ k.value }}</b
            ><small>{{ k.note }}</small>
          </div>
        }
      </div>
      <div class="profile-grid">
        <div>
          <div class="section-title"><h2>Dòng thời gian</h2></div>
          <div class="timeline">
            @for (item of timeline(); track item.key) {
              <article>
                <time>{{ item.date | date: 'dd MMM yyyy' }}</time>
                <div>
                  <b>{{ item.title }}</b>
                  <p>{{ item.detail }}</p>
                </div>
              </article>
            } @empty {
              <div class="empty small"><p>Chưa có hoạt động được ghi nhận.</p></div>
            }
          </div>
        </div>
        <form class="form-panel" (ngSubmit)="rename()">
          <h2>Đổi tên học sinh</h2>
          <p>ID không thay đổi. Tên cũ sẽ tự động lưu vào aliases.</p>
          <mat-form-field
            ><mat-label>Tên hiển thị mới</mat-label
            ><input matInput [(ngModel)]="newName" name="newName" /></mat-form-field
          ><button mat-flat-button [disabled]="!newName.trim()">Lưu tên mới</button>
        </form>
      </div>
    }
  </section>`,
  styles: [
    `
      @use '../../shared/page.scss';
      .profile-grid {
        display: grid;
        grid-template-columns: 1fr 340px;
        gap: 30px;
      }
      .timeline {
        border-left: 2px solid var(--line);
        padding-left: 22px;
      }
      .timeline article {
        display: grid;
        grid-template-columns: 110px 1fr;
        gap: 18px;
        padding: 0 0 24px;
        position: relative;
      }
      .timeline article:before {
        content: '';
        position: absolute;
        left: -29px;
        top: 4px;
        width: 12px;
        height: 12px;
        border-radius: 50%;
        background: var(--accent);
      }
      .timeline time {
        font-size: 12px;
        color: var(--muted);
      }
      .timeline p {
        margin: 4px 0;
      }
      .form-panel {
        margin-top: 34px;
      }
      @media (max-width: 800px) {
        .profile-grid {
          grid-template-columns: 1fr;
        }
        .timeline article {
          grid-template-columns: 80px 1fr;
        }
      }
    `,
  ],
})
export class StudentProfileComponent {
  readonly repo = inject(AppRepository);
  private route = inject(ActivatedRoute);
  readonly classId = this.route.snapshot.paramMap.get('classId')!;
  readonly studentId = this.route.snapshot.paramMap.get('studentId')!;
  readonly student = computed(() => this.repo.students().find((s) => s.id === this.studentId));
  readonly classModel = computed(() => this.repo.classes().find((c) => c.id === this.classId));
  readonly term = computed(
    () => this.repo.terms().find((t) => t.classId === this.classId && t.active)?.name ?? '',
  );
  newName = '';
  readonly sessionIds = computed(
    () =>
      new Set(
        this.repo
          .sessions()
          .filter((s) => s.classId === this.classId)
          .map((s) => s.id),
      ),
  );
  readonly kpis = computed(() => {
    const attendance = this.repo
      .attendance()
      .filter((a) => a.studentId === this.studentId && this.sessionIds().has(a.sessionId));
    const statuses = this.repo.homeworkStatuses().filter((h) => h.studentId === this.studentId);
    const assessmentIds = new Set(
      this.repo
        .assessments()
        .filter((a) => this.sessionIds().has(a.sessionId))
        .map((a) => a.id),
    );
    const results = this.repo
      .assessmentResults()
      .filter((r) => r.studentId === this.studentId && assessmentIds.has(r.assessmentId));
    return [
      {
        label: 'Chuyên cần',
        value: Math.round(calculateAttendanceRate(attendance)) + '%',
        note: `${attendance.filter((a) => a.status === 'ABSENT').length} buổi vắng`,
      },
      {
        label: 'Bài tập đúng hạn',
        value: Math.round(calculateHomeworkCompletionRate(statuses, false)) + '%',
        note: `${this.repo.pendingHomework(this.classId, '9999-12-31').filter((x) => x.student.id === this.studentId).length} đang chờ`,
      },
      {
        label: 'Sau bổ sung',
        value: Math.round(calculateHomeworkCompletionRate(statuses, true)) + '%',
        note: 'eventual completion',
      },
      {
        label: 'Điểm trung bình',
        value: Math.round(calculateAverageScore(results, this.repo.assessments())) + '%',
        note: `${results.length} bài kiểm tra`,
      },
    ];
  });
  readonly timeline = computed(() => {
    const sessions = new Map(this.repo.sessions().map((s) => [s.id, s]));
    const tasks = new Map(this.repo.homeworkTasks().map((t) => [t.id, t]));
    const assessments = new Map(this.repo.assessments().map((a) => [a.id, a]));
    return [
      ...this.repo
        .homeworkStatuses()
        .filter((h) => h.studentId === this.studentId)
        .flatMap((h) => {
          const t = tasks.get(h.taskId),
            s = t && sessions.get(t.sessionId);
          return t && s
            ? [{ key: h.id, date: s.date, title: t.title, detail: h.status.replaceAll('_', ' ') }]
            : [];
        }),
      ...this.repo
        .assessmentResults()
        .filter((r) => r.studentId === this.studentId)
        .flatMap((r) => {
          const a = assessments.get(r.assessmentId),
            s = a && sessions.get(a.sessionId);
          return a && s
            ? [
                {
                  key: r.id,
                  date: s.date,
                  title: a.title,
                  detail: r.score === undefined ? r.status : `${r.score} / ${a.maxScore}`,
                },
              ]
            : [];
        }),
    ].sort((a, b) => b.date.localeCompare(a.date));
  });
  async rename() {
    await this.repo.renameStudent(this.studentId, this.newName);
    this.newName = '';
  }
}
