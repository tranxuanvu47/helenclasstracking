import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { AppRepository } from '../../core/repositories/app.repository';
import { SyncService } from '../../core/sync/sync.service';
import {
  AssessmentType,
  AttendanceRecord,
  ClassSession,
  HomeworkCategory,
  HomeworkStatus,
  StudentNote,
} from '../../core/models/domain.models';

@Component({
  selector: 'app-daily-session',
  imports: [
    FormsModule,
    DatePipe,
    MatButtonModule,
    MatExpansionModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
  ],
  template: `<section class="session-page">
    <header class="session-head">
      <button mat-button (click)="move(-1)">‹ Ngày trước</button>
      <div>
        <span>{{ classModel()?.code }} · {{ termName() }}</span>
        <h1>{{ date() | date: 'EEEE, dd MMMM yyyy' }}</h1>
      </div>
      <button mat-button (click)="move(1)">Ngày sau ›</button>
    </header>
    @if (session()) {
      <div class="session-summary">
        <span
          ><b>{{ presentCount() }} / {{ roster().length }}</b> có mặt</span
        >
        <span
          ><b>{{ pending().length }}</b> bài đang chờ</span
        >
        <span class="saved" aria-live="polite">{{ saveMessage() }}</span>
      </div>
      <mat-accordion multi>
        <mat-expansion-panel [expanded]="true">
          <mat-expansion-panel-header
            ><mat-panel-title>Thông tin buổi học</mat-panel-title
            ><mat-panel-description
              >Khóa học, bài học và ghi chú của ngày này</mat-panel-description
            ></mat-expansion-panel-header
          >
          <div class="inline-form">
            <mat-form-field
              ><mat-label>Chủ đề (tùy chọn)</mat-label
              ><input matInput [(ngModel)]="topic" placeholder="Có thể để trống"
            /></mat-form-field>
            <mat-form-field
              ><mat-label>Bài học</mat-label
              ><input matInput [(ngModel)]="lesson" placeholder="Lesson 1"
            /></mat-form-field>
          </div>
          <mat-form-field class="full"
            ><mat-label>Ghi chú buổi học</mat-label
            ><textarea matInput rows="3" [(ngModel)]="classNote"></textarea>
          </mat-form-field>
          <button mat-flat-button (click)="saveSessionInfo()">Lưu thông tin buổi học</button>
        </mat-expansion-panel>

        <mat-expansion-panel [expanded]="true">
          <mat-expansion-panel-header
            ><mat-panel-title>Bài tập còn thiếu</mat-panel-title
            ><mat-panel-description
              >{{ pending().length }} mục từ các buổi trước</mat-panel-description
            ></mat-expansion-panel-header
          >
          @for (item of pending(); track item.status.id) {
            <div class="pending-row">
              <span class="avatar">{{ initials(item.student.displayName) }}</span
              ><span
                ><b>{{ item.student.displayName }}</b
                ><small
                  >{{ item.task.title }} · {{ item.session.date | date: 'dd/MM/yyyy' }} ·
                  {{ item.daysOverdue }} ngày</small
                ></span
              ><button mat-stroked-button (click)="resolve(item.status.id)">
                Đã bổ sung hôm nay
              </button>
            </div>
          } @empty {
            <p class="empty-line">Không có bài tập tồn đọng trước buổi này.</p>
          }
        </mat-expansion-panel>

        <mat-expansion-panel [expanded]="true">
          <mat-expansion-panel-header
            ><mat-panel-title>Chuyên cần</mat-panel-title
            ><mat-panel-description
              >Mặc định tất cả có mặt</mat-panel-description
            ></mat-expansion-panel-header
          >
          <div class="student-grid">
            @for (student of roster(); track student.id) {
              @let record = attendanceFor(student.id);
              <div class="student-status">
                <span
                  ><i>{{ initials(student.displayName) }}</i
                  ><b>{{ student.displayName }}</b></span
                >
                <div class="status-actions four">
                  <button
                    [class.selected]="record.status === 'PRESENT'"
                    (click)="mark(record, 'PRESENT')"
                  >
                    Có mặt</button
                  ><button
                    [class.danger]="record.status === 'ABSENT'"
                    (click)="mark(record, 'ABSENT')"
                  >
                    Vắng</button
                  ><button
                    [class.warning]="record.status === 'LATE'"
                    (click)="mark(record, 'LATE')"
                  >
                    Đi trễ
                  </button>
                  <button
                    [class.warning]="record.status === 'EARLY_LEAVE'"
                    (click)="mark(record, 'EARLY_LEAVE')"
                  >
                    Về sớm
                  </button>
                </div>
                @if (record.status === 'LATE') {
                  <label
                    >Phút trễ
                    <input
                      type="number"
                      min="1"
                      [ngModel]="record.lateMinutes"
                      (ngModelChange)="late(record, $event)"
                  /></label>
                }
                @if (record.status === 'EARLY_LEAVE') {
                  <label>Phút về sớm
                    <input type="number" min="1" [ngModel]="record.earlyLeaveMinutes"
                      (ngModelChange)="earlyLeave(record, $event)" />
                  </label>
                }
                @if (record.status !== 'PRESENT') {
                  <label>Lý do
                    <input class="reason-input" [ngModel]="record.reason ?? ''"
                      (change)="attendanceReason(record, $any($event.target).value)" />
                  </label>
                }
              </div>
            }
          </div>
        </mat-expansion-panel>

        <mat-expansion-panel>
          <mat-expansion-panel-header
            ><mat-panel-title>Bài tập về nhà</mat-panel-title
            ><mat-panel-description
              >Chỉ chọn học sinh chưa hoàn thành</mat-panel-description
            ></mat-expansion-panel-header
          >
          <div class="inline-form">
            <mat-form-field
              ><mat-label>Tên bài tập</mat-label
              ><input
                matInput
                [(ngModel)]="homeworkTitle"
                placeholder="WS Unit 5" /></mat-form-field
            ><mat-form-field
              ><mat-label>Loại</mat-label
              ><mat-select [(ngModel)]="homeworkCategory"
                ><mat-option value="WORKSHEET">Worksheet</mat-option
                ><mat-option value="WORKBOOK">Workbook</mat-option
                ><mat-option value="VOCABULARY">Vocabulary</mat-option
                ><mat-option value="OTHER">Khác</mat-option></mat-select
              ></mat-form-field
            >
          </div>
          <div class="exception-grid">
            @for (student of roster(); track student.id) {
              <label
                ><span>{{ student.displayName }}</span
                ><select
                  [ngModel]="hwExceptions().get(student.id) || 'COMPLETED'"
                  (ngModelChange)="setException(student.id, $event)"
                >
                  <option value="COMPLETED">Đã hoàn thành</option>
                  <option value="INCOMPLETE">Chưa hoàn thành</option>
                  <option value="DID_NOT_BRING">Không mang bài</option>
                  <option value="NOT_SUBMITTED">Chưa nộp</option>
                  <option value="EXCUSED">Được miễn</option>
                </select></label
              >
            }
          </div>
          <button
            mat-flat-button
            [disabled]="!homeworkTitle.trim() || saving()"
            (click)="saveHomework()"
          >
            Lưu bài tập
          </button>
        </mat-expansion-panel>

        @for (type of commonAssessments; track type.value) {
          <mat-expansion-panel>
            <mat-expansion-panel-header
              ><mat-panel-title>{{ type.label }}</mat-panel-title
              ><mat-panel-description
                >Nhập điểm rồi Enter để xuống dòng</mat-panel-description
              ></mat-expansion-panel-header
            >
            <div class="inline-form">
              <mat-form-field
                ><mat-label>Tên bài</mat-label
                ><input matInput [(ngModel)]="assessmentTitle[type.value]" /></mat-form-field
              ><mat-form-field
                ><mat-label>Điểm tối đa</mat-label
                ><input matInput type="number" min="1" [(ngModel)]="maxScore[type.value]"
              /></mat-form-field>
            </div>
            <div class="score-grid">
              @for (student of roster(); track student.id) {
                <label
                  ><span>{{ student.displayName }}</span
                  ><input
                    type="number"
                    min="0"
                    [max]="maxScore[type.value]"
                    [ngModel]="scoreFor(type.value, student.id)"
                    (ngModelChange)="setScore(type.value, student.id, $event)"
                    (keydown.enter)="focusNext($event)"
                  /><small>/ {{ maxScore[type.value] }}</small></label
                >
              }
            </div>
            <button
              mat-flat-button
              (click)="saveAssessment(type.value)"
              [disabled]="
                !assessmentTitle[type.value].trim() || maxScore[type.value] <= 0 || saving()
              "
            >
              Lưu điểm
            </button>
          </mat-expansion-panel>
        }
        <mat-expansion-panel>
          <mat-expansion-panel-header
            ><mat-panel-title>Bài kiểm tra khác</mat-panel-title
            ><mat-panel-description
              >Có thể thêm nhiều bài trong cùng buổi học</mat-panel-description
            ></mat-expansion-panel-header
          >
          @if (additionalAssessments().length) {
            <div class="assessment-list">
              @for (assessment of additionalAssessments(); track assessment.id) {
                <div>
                  <b>{{ assessmentTypeLabel(assessment.type) }} · {{ assessment.title }}</b
                  ><span
                    >{{ completedCount(assessment.id) }} / {{ roster().length }} học sinh có điểm ·
                    tối đa {{ assessment.maxScore }}</span
                  >
                </div>
              }
            </div>
          }
          <div class="inline-form">
            <mat-form-field
              ><mat-label>Loại bài kiểm tra</mat-label
              ><mat-select [(ngModel)]="additionalType">
                @for (option of additionalTypes; track option.value) {
                  <mat-option [value]="option.value">{{ option.label }}</mat-option>
                }
              </mat-select></mat-form-field
            ><mat-form-field
              ><mat-label>Tên bài</mat-label
              ><input matInput [(ngModel)]="additionalTitle" placeholder="Spelling Unit 5"
            /></mat-form-field>
          </div>
          <mat-form-field
            ><mat-label>Điểm tối đa</mat-label
            ><input matInput type="number" min="1" [(ngModel)]="additionalMaxScore"
          /></mat-form-field>
          <div class="score-grid">
            @for (student of roster(); track student.id) {
              <label
                ><span>{{ student.displayName }}</span
                ><input
                  type="number"
                  min="0"
                  [max]="additionalMaxScore"
                  [ngModel]="additionalScoreFor(student.id)"
                  (ngModelChange)="setAdditionalScore(student.id, $event)"
                  (keydown.enter)="focusNext($event)"
                /><small>/ {{ additionalMaxScore }}</small></label
              >
            }
          </div>
          <button
            mat-flat-button
            (click)="addAdditionalAssessment()"
            [disabled]="!additionalTitle.trim() || additionalMaxScore <= 0 || saving()"
          >
            Thêm bài kiểm tra
          </button>
        </mat-expansion-panel>

        <mat-expansion-panel>
          <mat-expansion-panel-header>
            <mat-panel-title>Ghi chú học sinh</mat-panel-title>
            <mat-panel-description>Lưu nhận xét theo từng buổi học</mat-panel-description>
          </mat-expansion-panel-header>
          <div class="note-form">
            <mat-form-field appearance="fill">
              <mat-label>Học sinh</mat-label>
              <mat-select [(ngModel)]="noteStudentId">
                @for (student of roster(); track student.id) {
                  <mat-option [value]="student.id">{{ student.displayName }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
            <mat-form-field appearance="fill">
              <mat-label>Loại ghi chú</mat-label>
              <mat-select [(ngModel)]="noteCategory">
                <mat-option value="POSITIVE">Tích cực</mat-option>
                <mat-option value="ACADEMIC">Học tập</mat-option>
                <mat-option value="BEHAVIOR">Hành vi</mat-option>
                <mat-option value="MATERIAL">Giáo trình / đồ dùng</mat-option>
                <mat-option value="GENERAL">Chung</mat-option>
              </mat-select>
            </mat-form-field>
            <mat-form-field appearance="fill" class="note-text">
              <mat-label>Nội dung</mat-label>
              <textarea matInput rows="2" [(ngModel)]="noteText"></textarea>
            </mat-form-field>
            <button mat-flat-button (click)="saveStudentNote()"
              [disabled]="!noteStudentId || !noteText.trim() || saving()">Lưu ghi chú</button>
          </div>
          <div class="assessment-list">
            @for (note of sessionNotes(); track note.id) {
              <div><b>{{ studentName(note.studentId) }}</b><span>{{ note.text }}</span></div>
            } @empty {
              <p class="empty-line">Chưa có ghi chú trong buổi này.</p>
            }
          </div>
        </mat-expansion-panel>
      </mat-accordion>
    } @else {
      <div class="skeleton">Đang chuẩn bị buổi học…</div>
    }
  </section>`,
  styleUrl: './daily-session.component.scss',
})
export class DailySessionComponent {
  readonly repo = inject(AppRepository);
  private readonly sync = inject(SyncService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly params = toSignal(this.route.paramMap, {
    initialValue: this.route.snapshot.paramMap,
  });
  readonly classId = computed(() => this.params().get('classId') ?? '');
  readonly date = computed(() => this.params().get('date') ?? '');
  readonly session = signal<ClassSession | null>(null);
  readonly saving = signal(false);
  readonly saveMessage = signal('Dữ liệu được lưu an toàn trên thiết bị');
  readonly classModel = computed(() =>
    this.repo.classes().find((item) => item.id === this.classId()),
  );
  readonly termName = computed(
    () => this.repo.terms().find((item) => item.id === this.session()?.termId)?.name ?? '',
  );
  readonly roster = computed(() => this.repo.roster(this.classId(), this.date()));
  readonly attendance = computed(() =>
    this.session() ? this.repo.attendanceFor(this.session()!.id, this.roster()) : [],
  );
  readonly presentCount = computed(
    () => this.attendance().filter((item) => item.status !== 'ABSENT').length,
  );
  readonly pending = computed(() => this.repo.pendingHomework(this.classId(), this.date()));
  readonly hwExceptions = signal(new Map<string, HomeworkStatus>());
  readonly commonAssessments = [
    { value: 'VOCAB' as AssessmentType, label: 'Kiểm tra từ vựng' },
    { value: 'QUICK_TEST' as AssessmentType, label: 'Quick Test' },
  ];
  readonly additionalTypes = [
    { value: 'SPELLING' as AssessmentType, label: 'Spelling' },
    { value: 'LISTENING' as AssessmentType, label: 'Listening' },
    { value: 'READING' as AssessmentType, label: 'Reading' },
    { value: 'WRITING' as AssessmentType, label: 'Writing' },
    { value: 'SPEAKING' as AssessmentType, label: 'Speaking' },
    { value: 'OTHER' as AssessmentType, label: 'Khác' },
  ];
  readonly additionalAssessments = computed(() => {
    const sessionId = this.session()?.id;
    return sessionId
      ? this.repo
          .assessments()
          .filter(
            (item) =>
              item.sessionId === sessionId && item.type !== 'VOCAB' && item.type !== 'QUICK_TEST',
          )
      : [];
  });

  topic = '';
  lesson = '';
  classNote = '';
  homeworkTitle = '';
  homeworkCategory: HomeworkCategory = 'WORKSHEET';
  assessmentTitle: Record<AssessmentType, string> = {
    VOCAB: 'Unit ',
    QUICK_TEST: 'Quick Test',
    SPELLING: '',
    LISTENING: '',
    READING: '',
    WRITING: '',
    SPEAKING: '',
    OTHER: '',
  };
  maxScore: Record<AssessmentType, number> = {
    VOCAB: 20,
    QUICK_TEST: 20,
    SPELLING: 20,
    LISTENING: 20,
    READING: 20,
    WRITING: 20,
    SPEAKING: 20,
    OTHER: 20,
  };
  scores: Record<AssessmentType, Map<string, number | undefined>> = {
    VOCAB: new Map(),
    QUICK_TEST: new Map(),
    SPELLING: new Map(),
    LISTENING: new Map(),
    READING: new Map(),
    WRITING: new Map(),
    SPEAKING: new Map(),
    OTHER: new Map(),
  };
  additionalType: AssessmentType = 'SPELLING';
  additionalTitle = '';
  additionalMaxScore = 20;
  readonly additionalScores = signal(new Map<string, number | undefined>());
  noteStudentId = '';
  noteCategory: StudentNote['category'] = 'POSITIVE';
  noteText = '';
  readonly sessionNotes = computed(() =>
    this.repo.notes().filter((note) => note.sessionId === this.session()?.id),
  );

  constructor() {
    effect(() => {
      const ready = this.repo.loaded();
      const classId = this.classId();
      const date = this.date();
      if (ready && classId && date) untracked(() => void this.openSession(classId, date));
    });
  }

  private async openSession(classId: string, date: string): Promise<void> {
    this.session.set(null);
    const session = await this.repo.ensureSession(classId, date);
    if (this.classId() !== classId || this.date() !== date) return;
    this.session.set(session);
    this.topic = session.topic ?? '';
    this.lesson = session.lesson ?? '';
    this.classNote = session.classNote ?? '';
    this.additionalTitle = '';
    this.additionalType = 'SPELLING';
    this.additionalMaxScore = 20;
    this.additionalScores.set(new Map());
    const task = this.repo.homeworkTasks().find((item) => item.sessionId === session.id);
    this.homeworkTitle = task?.title ?? '';
    this.homeworkCategory = task?.category ?? 'WORKSHEET';
    this.hwExceptions.set(
      new Map(
        task
          ? this.repo
              .homeworkStatuses()
              .filter((item) => item.taskId === task.id && item.status !== 'COMPLETED')
              .map((item) => [item.studentId, item.status])
          : [],
      ),
    );
    for (const type of this.commonAssessments) {
      const assessment = this.repo
        .assessments()
        .find((item) => item.sessionId === session.id && item.type === type.value);
      this.assessmentTitle[type.value] =
        assessment?.title ?? (type.value === 'VOCAB' ? 'Unit ' : 'Quick Test');
      this.maxScore[type.value] = assessment?.maxScore ?? 20;
      this.scores[type.value] = new Map(
        assessment
          ? this.repo
              .assessmentResults()
              .filter((item) => item.assessmentId === assessment.id)
              .map((item) => [item.studentId, item.score])
          : [],
      );
    }
    this.saveMessage.set('Đã tải dữ liệu của ngày này');
  }

  attendanceFor(studentId: string): AttendanceRecord {
    return this.attendance().find((item) => item.studentId === studentId)!;
  }
  initials(name: string): string {
    return name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join('')
      .toUpperCase();
  }
  private saved(message: string): void {
    this.saveMessage.set(message);
  }
  private syncInBackground(): void {
    void this.sync.retry().catch(() => undefined);
  }

  async mark(record: AttendanceRecord, status: AttendanceRecord['status']): Promise<void> {
    await this.repo.saveAttendance({
      ...record,
      status,
      lateMinutes: status === 'LATE' ? record.lateMinutes || 5 : undefined,
      earlyLeaveMinutes: status === 'EARLY_LEAVE' ? record.earlyLeaveMinutes || 5 : undefined,
    });
    this.saved('Đã lưu chuyên cần trên thiết bị');
    this.syncInBackground();
  }
  async late(record: AttendanceRecord, value: number): Promise<void> {
    await this.repo.saveAttendance({
      ...record,
      status: 'LATE',
      lateMinutes: Math.max(1, Number(value) || 1),
    });
    this.saved('Đã lưu số phút đi trễ');
    this.syncInBackground();
  }
  async earlyLeave(record: AttendanceRecord, value: number): Promise<void> {
    await this.repo.saveAttendance({
      ...record,
      status: 'EARLY_LEAVE',
      lateMinutes: undefined,
      earlyLeaveMinutes: Math.max(1, Number(value) || 1),
    });
    this.saved('Đã lưu số phút về sớm');
    this.syncInBackground();
  }
  async attendanceReason(record: AttendanceRecord, reason: string): Promise<void> {
    await this.repo.saveAttendance({ ...record, reason: reason.trim() || undefined });
    this.saved('Đã lưu lý do chuyên cần');
    this.syncInBackground();
  }
  studentName(studentId: string): string {
    return this.repo.students().find((student) => student.id === studentId)?.displayName ?? 'Học sinh';
  }
  async saveStudentNote(): Promise<void> {
    const session = this.session();
    if (!session || !this.noteStudentId || !this.noteText.trim()) return;
    this.saving.set(true);
    try {
      await this.repo.addNote(session.id, this.noteStudentId, this.noteCategory, this.noteText);
      this.noteText = '';
      this.saved('Đã lưu ghi chú học sinh');
      this.syncInBackground();
    } finally {
      this.saving.set(false);
    }
  }
  async saveSessionInfo(): Promise<void> {
    const session = this.session();
    if (!session) return;
    this.saving.set(true);
    try {
      const updated = {
        ...session,
        topic: this.topic.trim() || undefined,
        lesson: this.lesson.trim() || undefined,
        classNote: this.classNote.trim() || undefined,
      };
      await this.repo.saveSession(updated);
      this.session.set(this.repo.sessions().find((item) => item.id === session.id) ?? updated);
      this.saved('Đã lưu thông tin buổi học');
      this.syncInBackground();
    } finally {
      this.saving.set(false);
    }
  }
  setException(studentId: string, status: HomeworkStatus): void {
    this.hwExceptions.update((current) => {
      const next = new Map(current);
      status === 'COMPLETED' ? next.delete(studentId) : next.set(studentId, status);
      return next;
    });
  }
  async saveHomework(): Promise<void> {
    const session = this.session();
    if (!session || !this.homeworkTitle.trim()) return;
    this.saving.set(true);
    try {
      await this.repo.saveDailyHomework(
        session.id,
        this.homeworkTitle,
        this.homeworkCategory,
        this.hwExceptions(),
        this.roster(),
      );
      this.saved('Đã lưu bài tập trên thiết bị');
      this.syncInBackground();
    } finally {
      this.saving.set(false);
    }
  }
  async resolve(statusId: string): Promise<void> {
    const session = this.session();
    if (session) {
      await this.repo.resolveHomework(statusId, session.id, this.date());
      this.saved('Đã ghi nhận bài bổ sung');
      this.syncInBackground();
    }
  }
  scoreFor(type: AssessmentType, studentId: string): number | undefined {
    return this.scores[type].get(studentId);
  }
  setScore(type: AssessmentType, studentId: string, value: number | string | null): void {
    const score = value === null || value === '' ? undefined : Number(value);
    const next = new Map(this.scores[type]);
    next.set(studentId, score !== undefined && Number.isFinite(score) ? score : undefined);
    this.scores[type] = next;
  }
  async saveAssessment(type: AssessmentType): Promise<void> {
    const session = this.session();
    const max = Number(this.maxScore[type]);
    if (!session || !this.assessmentTitle[type].trim() || max <= 0) return;
    if (
      [...this.scores[type].values()].some(
        (value) => value !== undefined && (value < 0 || value > max),
      )
    ) {
      this.saved(`Điểm phải nằm trong khoảng 0–${max}`);
      return;
    }
    this.saving.set(true);
    try {
      await this.repo.saveDailyAssessment(
        session.id,
        type,
        this.assessmentTitle[type],
        max,
        this.scores[type],
        this.roster(),
      );
      this.saved(`Đã lưu ${type === 'VOCAB' ? 'điểm từ vựng' : 'điểm Quick Test'}`);
      this.syncInBackground();
    } finally {
      this.saving.set(false);
    }
  }
  assessmentTypeLabel(type: AssessmentType): string {
    return this.additionalTypes.find((item) => item.value === type)?.label ?? type;
  }
  completedCount(assessmentId: string): number {
    return this.repo
      .assessmentResults()
      .filter((item) => item.assessmentId === assessmentId && item.score !== undefined).length;
  }
  additionalScoreFor(studentId: string): number | undefined {
    return this.additionalScores().get(studentId);
  }
  setAdditionalScore(studentId: string, value: number | string | null): void {
    const score = value === null || value === '' ? undefined : Number(value);
    this.additionalScores.update((current) => {
      const next = new Map(current);
      next.set(studentId, score !== undefined && Number.isFinite(score) ? score : undefined);
      return next;
    });
  }
  async addAdditionalAssessment(): Promise<void> {
    const session = this.session();
    const max = Number(this.additionalMaxScore);
    if (!session || !this.additionalTitle.trim() || max <= 0) return;
    if (
      [...this.additionalScores().values()].some(
        (value) => value !== undefined && (value < 0 || value > max),
      )
    ) {
      this.saved(`Điểm phải nằm trong khoảng 0–${max}`);
      return;
    }
    this.saving.set(true);
    try {
      await this.repo.createAdditionalAssessment(
        session.id,
        this.additionalType,
        this.additionalTitle,
        max,
        this.additionalScores(),
        this.roster(),
      );
      this.additionalTitle = '';
      this.additionalScores.set(new Map());
      this.saved('Đã thêm bài kiểm tra khác');
      this.syncInBackground();
    } finally {
      this.saving.set(false);
    }
  }
  focusNext(event: Event): void {
    event.preventDefault();
    const panel = (event.target as HTMLElement).closest('.mat-expansion-panel');
    const inputs = [...(panel?.querySelectorAll<HTMLInputElement>('.score-grid input') ?? [])];
    inputs[inputs.indexOf(event.target as HTMLInputElement) + 1]?.focus();
  }
  move(days: number): void {
    const value = new Date(`${this.date()}T00:00:00`);
    value.setDate(value.getDate() + days);
    void this.router.navigate([
      '/classes',
      this.classId(),
      'session',
      value.toISOString().slice(0, 10),
    ]);
  }
}
