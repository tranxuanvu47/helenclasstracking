import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { AppRepository } from '../../core/repositories/app.repository';
import { ExcelExportService } from '../../core/reports/excel-export.service';
import { buildReport } from '../../core/reports/report-builder';
import { StudentSummary } from '../../core/models/domain.models';

@Component({
  selector: 'app-reports',
  imports: [FormsModule, MatButtonModule, MatFormFieldModule, MatSelectModule, MatInputModule],
  template: `<section class="page"><div class="page-head"><div><p class="eyebrow">Phân tích</p><h1>Báo cáo</h1><p>Xem trước số liệu chuẩn hóa và xuất workbook DETAILS, SUMMARY, CHARTS.</p></div></div>
    <div class="report-layout"><form class="form-panel"><h2>Phạm vi báo cáo</h2>
      <mat-form-field><mat-label>Lớp</mat-label><mat-select [ngModel]="classId()" (ngModelChange)="selectClass($event)" name="classId"><mat-option value="">Chọn lớp</mat-option>@for(c of repo.activeClasses();track c.id){<mat-option [value]="c.id">{{c.code}} · {{c.name}}</mat-option>}</mat-select></mat-form-field>
      <mat-form-field><mat-label>Học sinh (tùy chọn)</mat-label><mat-select [ngModel]="studentId()" (ngModelChange)="studentId.set($event)" name="studentId"><mat-option value="">Toàn lớp</mat-option>@for(s of availableStudents();track s.id){<mat-option [value]="s.id">{{s.displayName}}</mat-option>}</mat-select></mat-form-field>
      <mat-form-field><mat-label>Khóa học (tùy chọn)</mat-label><mat-select [ngModel]="courseId()" (ngModelChange)="courseId.set($event)" name="courseId"><mat-option value="">Tất cả khóa học</mat-option>@for(course of courses();track course.id){<mat-option [value]="course.id">{{course.name}}</mat-option>}</mat-select></mat-form-field>
      <div class="dates"><mat-form-field><mat-label>Từ ngày</mat-label><input matInput type="date" [ngModel]="from()" (ngModelChange)="from.set($event)" name="from"></mat-form-field><mat-form-field><mat-label>Đến ngày</mat-label><input matInput type="date" [ngModel]="to()" (ngModelChange)="to.set($event)" name="to"></mat-form-field></div>
      @if(from()>to()){<p class="error">Ngày bắt đầu phải trước ngày kết thúc.</p>}
      <button mat-flat-button type="button" [disabled]="!classId() || from()>to() || exporting()" (click)="export()">{{exporting()?'Đang tạo file…':'Xuất Excel'}}</button>
    </form><div><div class="section-title"><h2>Xem trước</h2><span>{{sessionCount()}} buổi trong phạm vi</span></div>
      @if(!classId()){<div class="empty"><h2>Chọn một lớp</h2><p>Số liệu sẽ xuất hiện ở đây trước khi tải file Excel.</p></div>}
      @else if(!report().students.length){<div class="empty"><h2>Không có học sinh trong phạm vi</h2><p>Hãy kiểm tra ngày nhập học, ngày rời lớp hoặc khoảng thời gian báo cáo.</p></div>}
      @else{<div class="kpi-grid">@for(k of preview();track k.label){<div><span>{{k.label}}</span><b>{{k.value}}</b><small>{{k.note}}</small></div>}</div>
        <div class="student-table"><div class="row header"><span>Học sinh</span><span>Chuyên cần</span><span>Bài tập</span><span>Điểm TB</span></div>@for(s of report().summaries;track s.studentId){<div class="row"><span>{{s.studentId}}</span><span>{{round(s.attendanceRate)}}%</span><span>{{round(s.eventualHomeworkRate)}}%</span><span>{{round(s.overallAssessmentAverage ?? 0)}}%</span></div>}</div>
        <div class="notice"><b>Dữ liệu xuất thực tế</b><p>DETAILS có {{report().details.length}} dòng theo học sinh/buổi; SUMMARY có KPI; CHARTS có biểu đồ PNG.</p></div>
        <div class="notice"><b>Nhận xét nhanh</b><p>{{ narrative() }}</p></div>}
    </div></div></section>`,
  styles: [`@use '../../shared/page.scss';.report-layout{display:grid;grid-template-columns:350px 1fr;gap:30px;align-items:start}.dates{display:grid;grid-template-columns:1fr 1fr;gap:8px}.notice{margin-top:20px;padding:18px;border-radius:12px;background:var(--accent-soft)}.notice p{margin-bottom:0}.student-table{margin-top:20px}.student-table .row{grid-template-columns:2fr 1fr 1fr 1fr}.error{margin-top:-8px}@media(max-width:800px){.report-layout{grid-template-columns:1fr}.kpi-grid{grid-template-columns:repeat(2,1fr)}}`],
})
export class ReportsComponent {
  readonly repo = inject(AppRepository);
  private readonly excel = inject(ExcelExportService);
  readonly classId = signal('');
  readonly studentId = signal('');
  readonly courseId = signal('');
  readonly from = signal(`${new Date().getFullYear()}-01-01`);
  readonly to = signal(localDate());
  readonly exporting = signal(false);
  readonly courses = computed(() => this.repo.terms().filter((term) => term.classId === this.classId()).sort((a,b) => b.startDate.localeCompare(a.startDate)));
  readonly range = computed(() => { const course = this.courses().find((item) => item.id === this.courseId()); return { from: course && course.startDate > this.from() ? course.startDate : this.from(), to: course?.endDate && course.endDate < this.to() ? course.endDate : this.to() }; });
  readonly report = computed(() => buildReport(this.repo, this.classId(), this.studentId(), this.range().from, this.range().to));
  readonly availableStudents = computed(() => buildReport(this.repo, this.classId(), '', this.from(), this.to()).students);
  readonly sessionCount = computed(() => this.repo.sessions().filter(item => item.classId === this.classId() && item.date >= this.from() && item.date <= this.to()).length);
  readonly preview = computed(() => {
    const summaries = this.report().summaries;
    const avg = (key: keyof StudentSummary) => summaries.length ? summaries.reduce((sum, item) => sum + Number(item[key] ?? 0), 0) / summaries.length : 0;
    return [{ label: 'Học sinh', value: summaries.length, note: 'trong phạm vi' }, { label: 'Chuyên cần', value: `${this.round(avg('attendanceRate'))}%`, note: 'đi trễ vẫn tính có mặt' }, { label: 'Bài tập', value: `${this.round(avg('eventualHomeworkRate'))}%`, note: 'sau bổ sung' }, { label: 'Điểm trung bình', value: `${this.round(avg('overallAssessmentAverage'))}%`, note: 'đã chuẩn hóa' }];
  });
  readonly narrative = computed(() => { const p = this.preview(); if (!this.report().summaries.length) return 'Chưa đủ dữ liệu để tạo nhận xét.'; const attendance = String(p[1].value); return `Trong phạm vi đã chọn, lớp đạt chuyên cần ${attendance}, hoàn thành bài tập ${p[2].value} và điểm trung bình ${p[3].value}. ${Number(attendance.replace('%','')) < 85 ? 'Nên ưu tiên theo dõi các trường hợp vắng và đi trễ.' : 'Mức chuyên cần đang ổn định.'}`; });
  selectClass(id: string): void { this.classId.set(id); this.studentId.set(''); this.courseId.set(''); }
  round(value: number): number { return Math.round(value); }
  async export(): Promise<void> {
    this.exporting.set(true);
    try {
      const classModel = this.repo.classes().find(item => item.id === this.classId());
      const selected = this.report().students.find(item => item.id === this.studentId());
      await this.excel.exportReport(`Helen-${classModel?.code ?? 'report'}${selected ? `-${selected.displayName}` : ''}`, this.report().details, this.report().summaries, { className: classModel?.name ?? '', studentName: selected?.displayName, from: this.from(), to: this.to() });
    } finally { this.exporting.set(false); }
  }
}

function localDate(): string { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`; }
