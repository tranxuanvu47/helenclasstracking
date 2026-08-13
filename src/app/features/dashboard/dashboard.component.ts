import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { AppRepository } from '../../core/repositories/app.repository';

@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, DatePipe, MatButtonModule],
  template: `<section class="page">
    <div class="hero">
      <div>
        <p class="eyebrow">Không gian làm việc hôm nay</p>
        <h1>Chào cô Helen</h1>
        <p>Theo dõi lớp học nhẹ nhàng, mọi thay đổi đều được lưu ngay trên thiết bị.</p>
      </div>
      <a mat-flat-button routerLink="/classes">Mở danh sách lớp</a>
    </div>
    @if (!repo.loaded()) {
      <div class="skeleton">Đang tải dữ liệu lớp học…</div>
    } @else if (!cards().length) {
      <div class="empty">
        <span class="empty-icon">H</span>
        <h2>Tạo lớp học đầu tiên</h2>
        <p>Thêm roster một lần, sau đó chỉ cần chọn các trường hợp ngoại lệ mỗi buổi.</p>
        <a mat-flat-button routerLink="/classes">Tạo lớp</a>
      </div>
    } @else {
      <div class="section-title">
        <h2>Lớp đang hoạt động</h2>
        <span>{{ cards().length }} lớp</span>
      </div>
      <div class="class-grid">
        @for (card of cards(); track card.id) {
          <article>
            <div class="class-top">
              <span class="code">{{ card.code }}</span
              ><span>{{ card.students }} học sinh</span>
            </div>
            <h2>{{ card.name }}</h2>
            <p>{{ card.term }}</p>
            <div class="metrics">
              <div>
                <b>{{ card.attendance }}%</b><span>Chuyên cần</span>
              </div>
              <div>
                <b>{{ card.homework }}%</b><span>Bài tập</span>
              </div>
              <div>
                <b [class.warn]="card.pending">{{ card.pending }}</b
                ><span>Đang chờ</span>
              </div>
            </div>
            <footer>
              <span
                >Buổi gần nhất<br /><b>{{
                  card.latest ? (card.latest | date: 'dd/MM/yyyy') : 'Chưa có'
                }}</b></span
              ><a mat-stroked-button [routerLink]="['/classes', card.id]">Mở lớp</a>
            </footer>
          </article>
        }
      </div>
    }
  </section>`,
  styleUrl: '../../shared/page.scss',
})
export class DashboardComponent {
  readonly repo = inject(AppRepository);
  readonly cards = computed(() =>
    this.repo.activeClasses().map((c) => {
      const roster = this.repo.roster(c.id);
      const sessions = this.repo.sessions().filter((s) => s.classId === c.id);
      const sessionIds = new Set(sessions.map((s) => s.id));
      const attendance = this.repo.attendance().filter((a) => sessionIds.has(a.sessionId));
      const taskIds = new Set(
        this.repo
          .homeworkTasks()
          .filter((t) => sessionIds.has(t.sessionId))
          .map((t) => t.id),
      );
      const statuses = this.repo.homeworkStatuses().filter((s) => taskIds.has(s.taskId));
      return {
        id: c.id,
        code: c.code,
        name: c.name,
        students: roster.length,
        term:
          this.repo.terms().find((t) => t.classId === c.id && t.active)?.name ?? 'Chưa có khóa học',
        attendance: attendance.length
          ? Math.round(
              (attendance.filter((a) => a.status !== 'ABSENT').length / attendance.length) * 100,
            )
          : 100,
        homework: statuses.length
          ? Math.round(
              (statuses.filter((s) => s.status === 'COMPLETED' || s.status === 'MADE_UP').length /
                statuses.filter((s) => s.status !== 'EXCUSED').length) *
                100,
            )
          : 100,
        pending: this.repo.pendingHomework(c.id, '9999-12-31').length,
        latest: sessions.sort((a, b) => b.date.localeCompare(a.date))[0]?.date,
      };
    }),
  );
}
