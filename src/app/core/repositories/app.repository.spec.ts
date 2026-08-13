import { TestBed } from '@angular/core/testing';
import { LocalDatabaseService } from '../storage/local-database.service';
import { Student } from '../models/domain.models';
import { AppRepository } from './app.repository';
import { buildDailySheetRows } from '../sync/sync.service';

describe('AppRepository daily session persistence', () => {
  let repository: AppRepository;
  let stored: Map<string, unknown>;

  const student = (id: string): Student => ({
    id,
    displayName: id,
    aliases: [],
    createdAt: '2026-08-13T00:00:00.000Z',
    updatedAt: '2026-08-13T00:00:00.000Z',
  });

  beforeEach(() => {
    stored = new Map();
    TestBed.configureTestingModule({
      providers: [{
        provide: LocalDatabaseService,
        useValue: {
          put: async (store: string, value: { id: string }) => { stored.set(`${store}:${value.id}`, value); },
          pendingSync: async () => [],
        },
      }],
    });
    repository = TestBed.inject(AppRepository);
  });

  it('updates the daily homework and statuses instead of creating duplicates', async () => {
    const roster = [student('Anna'), student('Peter')];
    await repository.saveDailyHomework('session-1', 'WS Unit 5', 'WORKSHEET', new Map([['Anna', 'INCOMPLETE']]), roster);
    const taskId = repository.homeworkTasks()[0].id;
    const statusIds = repository.homeworkStatuses().map(item => item.id);

    await repository.saveDailyHomework('session-1', 'WS Unit 5 revised', 'WORKBOOK', new Map([['Peter', 'DID_NOT_BRING']]), roster);

    expect(repository.homeworkTasks()).toHaveLength(1);
    expect(repository.homeworkTasks()[0]).toMatchObject({ id: taskId, title: 'WS Unit 5 revised', category: 'WORKBOOK' });
    expect(repository.homeworkStatuses()).toHaveLength(2);
    expect(repository.homeworkStatuses().map(item => item.id).sort()).toEqual(statusIds.sort());
    expect(repository.homeworkStatuses().find(item => item.studentId === 'Anna')?.status).toBe('COMPLETED');
    expect(repository.homeworkStatuses().find(item => item.studentId === 'Peter')?.status).toBe('DID_NOT_BRING');
    expect(stored.size).toBe(3);
  });

  it('updates scores for the same assessment type and keeps existing IDs', async () => {
    const roster = [student('Anna'), student('Peter')];
    await repository.saveDailyAssessment('session-1', 'VOCAB', 'Unit 5', 20, new Map([['Anna', 18]]), roster);
    const assessmentId = repository.assessments()[0].id;
    const resultIds = repository.assessmentResults().map(item => item.id);

    await repository.saveDailyAssessment('session-1', 'VOCAB', 'Unit 5', 25, new Map([['Anna', 22], ['Peter', 20]]), roster);

    expect(repository.assessments()).toHaveLength(1);
    expect(repository.assessments()[0]).toMatchObject({ id: assessmentId, maxScore: 25 });
    expect(repository.assessmentResults()).toHaveLength(2);
    expect(repository.assessmentResults().map(item => item.id).sort()).toEqual(resultIds.sort());
    expect(repository.assessmentResults().find(item => item.studentId === 'Anna')?.score).toBe(22);
    expect(repository.assessmentResults().find(item => item.studentId === 'Peter')?.score).toBe(20);
    expect(stored.size).toBe(3);
  });

  it('allows multiple additional assessments of the same type in one session', async () => {
    const roster = [student('Anna')];
    await repository.createAdditionalAssessment('session-1', 'SPELLING', 'Spelling Unit 5', 10, new Map([['Anna', 8]]), roster);
    await repository.createAdditionalAssessment('session-1', 'SPELLING', 'Spelling Unit 6', 10, new Map([['Anna', 9]]), roster);

    expect(repository.assessments()).toHaveLength(2);
    expect(repository.assessments().map(item => item.title)).toEqual(['Spelling Unit 5', 'Spelling Unit 6']);
    expect(repository.assessmentResults()).toHaveLength(2);
  });

  it('groups one session into one human-friendly row with student bullet lines', () => {
    repository.students.set([student('Anna')]);
    repository.terms.set([{ id: 'term-1', classId: 'class-1', name: 'Movers 1', startDate: '2026-08-01', active: true, createdAt: 'created', updatedAt: 'updated' }]);
    repository.sessions.set([{ id: 'session-1', classId: 'class-1', termId: 'term-1', date: '2026-08-13', topic: 'Unit 5', createdAt: 'created', updatedAt: 'updated' }]);
    repository.attendance.set([{ id: 'attendance-1', sessionId: 'session-1', studentId: 'Anna', status: 'LATE', lateMinutes: 10, createdAt: 'created', updatedAt: 'updated' }]);
    repository.homeworkTasks.set([{ id: 'task-1', sessionId: 'session-1', title: 'WS Unit 5', category: 'WORKSHEET', createdAt: 'created', updatedAt: 'updated' }]);
    repository.homeworkStatuses.set([{ id: 'status-1', taskId: 'task-1', studentId: 'Anna', status: 'INCOMPLETE', createdAt: 'created', updatedAt: 'updated' }]);
    repository.assessments.set([{ id: 'assessment-1', sessionId: 'session-1', type: 'VOCAB', title: 'Unit 5', maxScore: 20, createdAt: 'created', updatedAt: 'updated' }]);
    repository.assessmentResults.set([{ id: 'result-1', assessmentId: 'assessment-1', studentId: 'Anna', score: 18, status: 'DONE', createdAt: 'created', updatedAt: 'updated' }]);
    repository.assessments.update(items => [...items,
      { id: 'assessment-2', sessionId: 'session-1', type: 'SPELLING', title: 'Spelling Unit 5', maxScore: 10, createdAt: 'created', updatedAt: 'updated' },
      { id: 'assessment-3', sessionId: 'session-1', type: 'LISTENING', title: 'Listening Unit 5', maxScore: 10, createdAt: 'created', updatedAt: 'updated' },
    ]);
    repository.assessmentResults.update(items => [...items,
      { id: 'result-2', assessmentId: 'assessment-2', studentId: 'Anna', score: 8, status: 'DONE', createdAt: 'created', updatedAt: 'updated' },
      { id: 'result-3', assessmentId: 'assessment-3', studentId: 'Anna', score: 9, status: 'DONE', createdAt: 'created', updatedAt: 'updated' },
    ]);

    const rows = buildDailySheetRows(repository, 'class-1');
    expect(rows).toHaveLength(2);
    expect(rows[1][0]).toBe('13/08/2026');
    expect(rows[1][1]).toBe('Movers 1');
    expect(rows[1][4]).toContain('• Đi trễ: Anna (10 phút)');
    expect(rows[1][5]).toContain('Chưa làm: Anna');
    expect(rows[1][6]).toContain('Anna: 18/20');
    expect(rows[1][8]).toContain('Spelling Unit 5');
    expect(rows[1][8]).toContain('Listening Unit 5');
  });
});
