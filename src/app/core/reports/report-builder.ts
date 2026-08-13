import { AppRepository } from '../repositories/app.repository';
import { Student, StudentSummary } from '../models/domain.models';
import { calculateAverageScore, calculateHomeworkCompletionRate, normalizeScore } from '../utils/calculations';
import { DetailRow } from './excel-export.service';

export interface ReportResult { students: Student[]; summaries: StudentSummary[]; details: DetailRow[]; }

export function buildReport(repo: AppRepository, classId: string, studentId: string, from: string, to: string): ReportResult {
  if (!classId || !from || !to || from > to) return { students: [], summaries: [], details: [] };
  const sessions = repo.sessions().filter(item => item.classId === classId && item.date >= from && item.date <= to).sort((a, b) => a.date.localeCompare(b.date));
  const sessionIds = new Set(sessions.map(item => item.id));
  const enrollmentIds = new Set(repo.enrollments().filter(item => item.classId === classId && item.startDate <= to && (!item.endDate || item.endDate >= from)).map(item => item.studentId));
  const students = repo.students().filter(item => enrollmentIds.has(item.id) && (!studentId || item.id === studentId)).sort((a, b) => a.displayName.localeCompare(b.displayName, 'vi'));
  const tasks = repo.homeworkTasks().filter(item => sessionIds.has(item.sessionId));
  const taskIds = new Set(tasks.map(item => item.id));
  const assessments = repo.assessments().filter(item => sessionIds.has(item.sessionId));
  const assessmentIds = new Set(assessments.map(item => item.id));
  const assessmentMap = new Map(assessments.map(item => [item.id, item]));
  const taskMap = new Map(tasks.map(item => [item.id, item]));

  const summaries = students.map(student => {
    const expected = sessions.filter(session => {
      const enrollment = repo.enrollments().find(item => item.classId === classId && item.studentId === student.id && item.startDate <= session.date && (!item.endDate || item.endDate >= session.date));
      return Boolean(enrollment);
    });
    const expectedIds = new Set(expected.map(item => item.id));
    const attendance = repo.attendance().filter(item => item.studentId === student.id && expectedIds.has(item.sessionId));
    const absent = attendance.filter(item => item.status === 'ABSENT').length;
    const homework = repo.homeworkStatuses().filter(item => item.studentId === student.id && taskIds.has(item.taskId));
    const results = repo.assessmentResults().filter(item => item.studentId === student.id && assessmentIds.has(item.assessmentId));
    const byType = (type: string) => calculateAverageScore(results.filter(result => assessmentMap.get(result.assessmentId)?.type === type), assessments);
    const normalized = results.flatMap(result => { const assessment = assessmentMap.get(result.assessmentId); return result.score === undefined || !assessment ? [] : [normalizeScore(result.score, assessment.maxScore)]; });
    return {
      studentId: student.displayName,
      sessions: expected.length,
      attendanceRate: expected.length ? (expected.length - absent) / expected.length * 100 : 0,
      absent,
      late: attendance.filter(item => item.status === 'LATE').length,
      averageLateMinutes: average(attendance.filter(item => item.status === 'LATE').map(item => item.lateMinutes ?? 0)),
      onTimeHomeworkRate: calculateHomeworkCompletionRate(homework, false),
      eventualHomeworkRate: calculateHomeworkCompletionRate(homework, true),
      pending: homework.filter(item => ['INCOMPLETE','NOT_SUBMITTED','DID_NOT_BRING','MAKEUP_REQUIRED'].includes(item.status) && !item.resolvedAt).length,
      vocabularyAverage: byType('VOCAB'),
      quickTestAverage: byType('QUICK_TEST'),
      overallAssessmentAverage: average(normalized),
      latestScore: normalized.at(-1),
    };
  });

  const details = sessions.flatMap(session => students.flatMap(student => {
    const enrollment = repo.enrollments().find(item => item.classId === classId && item.studentId === student.id && item.startDate <= session.date && (!item.endDate || item.endDate >= session.date));
    if (!enrollment) return [];
    const attendance = repo.attendance().find(item => item.sessionId === session.id && item.studentId === student.id);
    const homework = repo.homeworkStatuses().filter(item => item.studentId === student.id && taskMap.get(item.taskId)?.sessionId === session.id);
    const results = repo.assessmentResults().filter(item => item.studentId === student.id && assessmentMap.get(item.assessmentId)?.sessionId === session.id);
    const notes = repo.notes().filter(item => item.sessionId === session.id && item.studentId === student.id);
    return [{
      date: session.date,
      student: student.displayName,
      attendance: attendance?.status ?? 'PRESENT',
      lateMinutes: attendance?.lateMinutes,
      earlyLeaveMinutes: attendance?.earlyLeaveMinutes,
      homeworkTask: homework.map(item => taskMap.get(item.taskId)?.title ?? '').filter(Boolean).join('\n'),
      homeworkStatus: homework.map(item => item.status).join('\n'),
      assessmentType: results.map(item => assessmentMap.get(item.assessmentId)?.type ?? '').join('\n'),
      assessment: results.map(item => assessmentMap.get(item.assessmentId)?.title ?? '').join('\n'),
      score: results.map(item => item.score ?? '').join('\n'),
      maxScore: results.map(item => assessmentMap.get(item.assessmentId)?.maxScore ?? '').join('\n'),
      percentage: results.map(item => { const assessment = assessmentMap.get(item.assessmentId); return item.score === undefined || !assessment ? '' : `${normalizeScore(item.score, assessment.maxScore).toFixed(1)}%`; }).join('\n'),
      studentNote: notes.map(item => `[${item.category}] ${item.text}`).join('\n'),
      classNote: session.classNote,
    }];
  }));
  return { students, summaries, details };
}

const average = (values: number[]): number => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
