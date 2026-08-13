import { Injectable, computed, inject, signal } from '@angular/core';
import {
  Assessment,
  AttendanceRecord,
  ClassModel,
  ClassSession,
  Enrollment,
  HomeworkTask,
  PendingHomework,
  Student,
  StudentAssessment,
  StudentHomeworkStatus,
  StudentNote,
  StoreName,
  Term,
} from '../models/domain.models';
import { isPendingHomework } from '../utils/calculations';
import { LocalDatabaseService } from '../storage/local-database.service';

const now = () => new Date().toISOString();
export const makeEntity = <T extends { id: string; createdAt: string; updatedAt: string }>(
  value: Omit<T, 'id' | 'createdAt' | 'updatedAt'>,
): T => {
  const timestamp = now();
  return { ...value, id: crypto.randomUUID(), createdAt: timestamp, updatedAt: timestamp } as T;
};

@Injectable({ providedIn: 'root' })
export class AppRepository {
  private readonly db = inject(LocalDatabaseService);
  readonly classes = signal<ClassModel[]>([]);
  readonly terms = signal<Term[]>([]);
  readonly students = signal<Student[]>([]);
  readonly enrollments = signal<Enrollment[]>([]);
  readonly sessions = signal<ClassSession[]>([]);
  readonly attendance = signal<AttendanceRecord[]>([]);
  readonly homeworkTasks = signal<HomeworkTask[]>([]);
  readonly homeworkStatuses = signal<StudentHomeworkStatus[]>([]);
  readonly assessments = signal<Assessment[]>([]);
  readonly assessmentResults = signal<StudentAssessment[]>([]);
  readonly notes = signal<StudentNote[]>([]);
  readonly loaded = signal(false);
  readonly pendingCount = signal(0);
  readonly activeClasses = computed(() =>
    this.classes()
      .filter((item) => item.active)
      .sort((a, b) => a.code.localeCompare(b.code)),
  );

  async load(): Promise<void> {
    const [
      classes,
      terms,
      students,
      enrollments,
      sessions,
      attendance,
      tasks,
      statuses,
      assessments,
      results,
      notes,
    ] = await Promise.all([
      this.db.getAll<ClassModel>('classes'),
      this.db.getAll<Term>('terms'),
      this.db.getAll<Student>('students'),
      this.db.getAll<Enrollment>('enrollments'),
      this.db.getAll<ClassSession>('sessions'),
      this.db.getAll<AttendanceRecord>('attendance'),
      this.db.getAll<HomeworkTask>('homeworkTasks'),
      this.db.getAll<StudentHomeworkStatus>('homeworkStatus'),
      this.db.getAll<Assessment>('assessments'),
      this.db.getAll<StudentAssessment>('assessmentResults'),
      this.db.getAll<StudentNote>('notes'),
    ]);
    this.classes.set(classes);
    this.terms.set(terms);
    this.students.set(students);
    this.enrollments.set(enrollments);
    this.sessions.set(sessions);
    this.attendance.set(attendance);
    this.homeworkTasks.set(tasks);
    this.homeworkStatuses.set(statuses);
    this.assessments.set(assessments);
    this.assessmentResults.set(results);
    this.notes.set(notes);
    await this.refreshPendingCount();
    this.loaded.set(true);
  }

  async mergeSnapshot(
    snapshot: Partial<Record<StoreName, Array<{ id: string; updatedAt: string; [key: string]: unknown }>>>,
  ): Promise<void> {
    const stores: StoreName[] = [
      'classes', 'terms', 'students', 'enrollments', 'sessions', 'attendance',
      'homeworkTasks', 'homeworkStatus', 'assessments', 'assessmentResults', 'notes',
    ];
    for (const store of stores) {
      const remote = snapshot[store] ?? [];
      const local = new Map(
        (await this.db.getAll<{ id: string; updatedAt: string; [key: string]: unknown }>(store)).map(
          (item) => [item.id, item],
        ),
      );
      const merged = remote.map((item) => {
        const current = local.get(item.id);
        return current && current.updatedAt > item.updatedAt ? current : item;
      });
      await this.db.putMany(store, merged, false);
    }
    await this.load();
  }

  private async persist<T extends { id: string; updatedAt: string }>(
    store: Parameters<LocalDatabaseService['put']>[0],
    state: { update(fn: (items: T[]) => T[]): void },
    value: T,
  ): Promise<void> {
    await this.db.put(store, value as T & { [key: string]: unknown });
    state.update((items) => [...items.filter((item) => item.id !== value.id), value]);
    await this.refreshPendingCount();
  }
  private async refreshPendingCount(): Promise<void> {
    this.pendingCount.set((await this.db.pendingSync()).length);
  }

  async createClass(input: {
    code: string;
    name: string;
    description?: string;
    termName: string;
    level?: string;
    startDate: string;
  }): Promise<ClassModel> {
    if (this.classes().some((item) => item.code.toLowerCase() === input.code.trim().toLowerCase()))
      throw new Error('Mã lớp đã tồn tại. Hãy chọn mã khác.');
    const classModel = makeEntity<ClassModel>({
      code: input.code.trim().toUpperCase(),
      name: input.name.trim() || input.code.trim().toUpperCase(),
      description: input.description?.trim(),
      active: true,
    });
    const term = makeEntity<Term>({
      classId: classModel.id,
      name: input.termName.trim(),
      level: input.level?.trim(),
      startDate: input.startDate,
      active: true,
    });
    await this.persist('classes', this.classes, classModel);
    await this.persist('terms', this.terms, term);
    return classModel;
  }

  async addStudents(classId: string, rawNames: string, startDate: string): Promise<void> {
    const names = rawNames
      .split(/[\n,]+/)
      .map((value) => value.trim())
      .filter(Boolean);
    for (const displayName of names) {
      const student = makeEntity<Student>({ displayName, aliases: [] });
      const enrollment = makeEntity<Enrollment>({
        studentId: student.id,
        classId,
        startDate,
        status: 'ACTIVE',
      });
      await this.persist('students', this.students, student);
      await this.persist('enrollments', this.enrollments, enrollment);
    }
  }

  async renameStudent(studentId: string, displayName: string): Promise<void> {
    const current = this.students().find((item) => item.id === studentId);
    if (!current) return;
    const student = {
      ...current,
      displayName: displayName.trim(),
      aliases:
        current.displayName === displayName.trim()
          ? current.aliases
          : [...new Set([...current.aliases, current.displayName])],
      updatedAt: now(),
    };
    await this.persist('students', this.students, student);
  }

  async createCourse(classId: string, input: { name: string; level?: string; startDate: string; endDate?: string }): Promise<void> {
    for (const current of this.terms().filter((item) => item.classId === classId && item.active)) await this.persist('terms', this.terms, { ...current, active: false, endDate: current.endDate ?? input.startDate, updatedAt: now() });
    await this.persist('terms', this.terms, makeEntity<Term>({ classId, name: input.name.trim(), level: input.level?.trim(), startDate: input.startDate, endDate: input.endDate || undefined, active: true }));
  }
  async updateEnrollment(enrollmentId: string, status: Enrollment['status'], date: string): Promise<void> {
    const current = this.enrollments().find((item) => item.id === enrollmentId); if (!current) return;
    await this.persist('enrollments', this.enrollments, { ...current, status, endDate: status === 'LEFT' ? date : undefined, updatedAt: now() });
  }
  async enrollExistingStudent(studentId: string, classId: string, startDate: string): Promise<void> {
    const current = this.enrollments().find((item) => item.studentId === studentId && item.classId === classId);
    if (current) { await this.persist('enrollments', this.enrollments, { ...current, status: 'ACTIVE', startDate, endDate: undefined, updatedAt: now() }); return; }
    await this.persist('enrollments', this.enrollments, makeEntity<Enrollment>({ studentId, classId, startDate, status: 'ACTIVE' }));
  }

  roster(classId: string, date = new Date().toISOString().slice(0, 10)): Student[] {
    const ids = new Set(
      this.enrollments()
        .filter(
          (item) =>
            item.classId === classId &&
            item.startDate <= date &&
            (!item.endDate || item.endDate >= date) &&
            item.status === 'ACTIVE',
        )
        .map((item) => item.studentId),
    );
    return this.students()
      .filter((item) => ids.has(item.id))
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  }

  async ensureSession(classId: string, date: string): Promise<ClassSession> {
    const found = this.sessions().find((item) => item.classId === classId && item.date === date);
    if (found) return found;
    const term =
      this.terms().find(
        (item) =>
          item.classId === classId &&
          item.active &&
          item.startDate <= date &&
          (!item.endDate || item.endDate >= date),
      ) ?? this.terms().find((item) => item.classId === classId);
    if (!term) throw new Error('Lớp chưa có khóa học phù hợp với ngày đã chọn.');
    const session = makeEntity<ClassSession>({ classId, termId: term.id, date });
    await this.persist('sessions', this.sessions, session);
    return session;
  }

  attendanceFor(sessionId: string, roster: Student[]): AttendanceRecord[] {
    return roster.map(
      (student) =>
        this.attendance().find(
          (item) => item.sessionId === sessionId && item.studentId === student.id,
        ) ?? makeEntity<AttendanceRecord>({ sessionId, studentId: student.id, status: 'PRESENT' }),
    );
  }
  async saveAttendance(record: AttendanceRecord): Promise<void> {
    await this.persist('attendance', this.attendance, { ...record, updatedAt: now() });
  }
  async saveSession(session: ClassSession): Promise<void> {
    await this.persist('sessions', this.sessions, { ...session, updatedAt: now() });
  }

  async saveDailyHomework(
    sessionId: string,
    title: string,
    category: HomeworkTask['category'],
    exceptions: Map<string, StudentHomeworkStatus['status']>,
    roster: Student[],
  ): Promise<HomeworkTask> {
    const existing = this.homeworkTasks().find((item) => item.sessionId === sessionId);
    const task = existing
      ? { ...existing, title: title.trim(), category, updatedAt: now() }
      : makeEntity<HomeworkTask>({ sessionId, title: title.trim(), category });
    await this.persist('homeworkTasks', this.homeworkTasks, task);
    for (const student of roster) {
      const current = this.homeworkStatuses().find(
        (item) => item.taskId === task.id && item.studentId === student.id,
      );
      const status = exceptions.get(student.id) ?? 'COMPLETED';
      const value = current
        ? {
            ...current,
            status,
            resolvedAt: undefined,
            resolvedSessionId: undefined,
            updatedAt: now(),
          }
        : makeEntity<StudentHomeworkStatus>({ taskId: task.id, studentId: student.id, status });
      await this.persist('homeworkStatus', this.homeworkStatuses, value);
    }
    return task;
  }

  pendingHomework(classId: string, beforeDate: string): PendingHomework[] {
    const sessions = new Map(
      this.sessions()
        .filter((item) => item.classId === classId && item.date < beforeDate)
        .map((item) => [item.id, item]),
    );
    const tasks = new Map(
      this.homeworkTasks()
        .filter((item) => sessions.has(item.sessionId))
        .map((item) => [item.id, item]),
    );
    const students = new Map(this.students().map((item) => [item.id, item]));
    return this.homeworkStatuses()
      .filter((item) => isPendingHomework(item) && tasks.has(item.taskId))
      .flatMap((status) => {
        const task = tasks.get(status.taskId)!;
        const session = sessions.get(task.sessionId)!;
        const student = students.get(status.studentId);
        if (!student) return [];
        const daysOverdue = Math.max(
          0,
          Math.floor((Date.parse(beforeDate) - Date.parse(session.date)) / 86400000),
        );
        return [{ task, status, student, session, daysOverdue }];
      })
      .sort((a, b) => b.daysOverdue - a.daysOverdue);
  }
  async resolveHomework(
    statusId: string,
    resolvedSessionId: string,
    resolvedAt: string,
  ): Promise<void> {
    const current = this.homeworkStatuses().find((item) => item.id === statusId);
    if (!current) return;
    await this.persist('homeworkStatus', this.homeworkStatuses, {
      ...current,
      status: 'MADE_UP',
      resolvedSessionId,
      resolvedAt,
      updatedAt: now(),
    });
  }

  async saveDailyAssessment(
    sessionId: string,
    type: Assessment['type'],
    title: string,
    maxScore: number,
    scores: Map<string, number | undefined>,
    roster: Student[],
  ): Promise<Assessment> {
    const existing = this.assessments().find(
      (item) => item.sessionId === sessionId && item.type === type,
    );
    const assessment = existing
      ? { ...existing, title: title.trim(), maxScore, updatedAt: now() }
      : makeEntity<Assessment>({ sessionId, type, title: title.trim(), maxScore });
    await this.persist('assessments', this.assessments, assessment);
    for (const student of roster) {
      const score = scores.get(student.id);
      const current = this.assessmentResults().find(
        (item) => item.assessmentId === assessment.id && item.studentId === student.id,
      );
      const value = current
        ? {
            ...current,
            score,
            status: score === undefined ? ('NOT_TESTED' as const) : ('DONE' as const),
            updatedAt: now(),
          }
        : makeEntity<StudentAssessment>({
            assessmentId: assessment.id,
            studentId: student.id,
            score,
            status: score === undefined ? 'NOT_TESTED' : 'DONE',
          });
      await this.persist('assessmentResults', this.assessmentResults, value);
    }
    return assessment;
  }
  async createAdditionalAssessment(
    sessionId: string,
    type: Assessment['type'],
    title: string,
    maxScore: number,
    scores: Map<string, number | undefined>,
    roster: Student[],
  ): Promise<Assessment> {
    const assessment = makeEntity<Assessment>({ sessionId, type, title: title.trim(), maxScore });
    await this.persist('assessments', this.assessments, assessment);
    for (const student of roster) {
      const score = scores.get(student.id);
      await this.persist(
        'assessmentResults',
        this.assessmentResults,
        makeEntity<StudentAssessment>({
          assessmentId: assessment.id,
          studentId: student.id,
          score,
          status: score === undefined ? 'NOT_TESTED' : 'DONE',
        }),
      );
    }
    return assessment;
  }
  async addNote(
    sessionId: string,
    studentId: string,
    category: StudentNote['category'],
    text: string,
  ): Promise<void> {
    await this.persist(
      'notes',
      this.notes,
      makeEntity<StudentNote>({ sessionId, studentId, category, text: text.trim() }),
    );
  }
}
