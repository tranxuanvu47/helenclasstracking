import { TestBed } from '@angular/core/testing';
import { AppRepository } from '../repositories/app.repository';
import { LocalDatabaseService } from '../storage/local-database.service';
import { buildReport } from './report-builder';

describe('report builder', () => {
  let repo: AppRepository;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [{ provide: LocalDatabaseService, useValue: { pendingSync: async () => [] } }] });
    repo = TestBed.inject(AppRepository);
    repo.students.set([{ id:'student-1', displayName:'Anna', aliases:[], createdAt:'x', updatedAt:'x' }]);
    repo.enrollments.set([{ id:'enrollment-1', studentId:'student-1', classId:'class-1', startDate:'2026-01-01', endDate:'2026-06-30', status:'LEFT', createdAt:'x', updatedAt:'x' }]);
    repo.sessions.set([
      { id:'session-1', classId:'class-1', termId:'term-1', date:'2026-06-01', createdAt:'x', updatedAt:'x' },
      { id:'session-2', classId:'class-1', termId:'term-1', date:'2026-06-08', createdAt:'x', updatedAt:'x' },
    ]);
  });

  it('includes historical enrollment and treats missing attendance exceptions as present', () => {
    repo.attendance.set([{ id:'attendance-1', sessionId:'session-2', studentId:'student-1', status:'ABSENT', createdAt:'x', updatedAt:'x' }]);
    const report = buildReport(repo, 'class-1', '', '2026-06-01', '2026-06-30');
    expect(report.students.map(item => item.displayName)).toEqual(['Anna']);
    expect(report.summaries[0]).toMatchObject({ sessions:2, absent:1, attendanceRate:50 });
    expect(report.details.map(item => item.attendance)).toEqual(['PRESENT','ABSENT']);
  });

  it('reacts to the selected date range', () => {
    const report = buildReport(repo, 'class-1', '', '2026-06-08', '2026-06-08');
    expect(report.summaries[0].sessions).toBe(1);
    expect(report.details).toHaveLength(1);
  });
});
