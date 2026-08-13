import { Assessment, AttendanceRecord, HomeworkTask, StudentAssessment, StudentHomeworkStatus } from '../models/domain.models';

export const normalizeScore = (score: number, maxScore: number): number => maxScore > 0 ? score / maxScore * 100 : 0;
export const average = (values: number[]): number => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;

export function calculateAttendanceRate(records: AttendanceRecord[], expectedSessions = records.length): number {
  if (!expectedSessions) return 0;
  const attended = records.filter(record => record.status !== 'ABSENT').length;
  return attended / expectedSessions * 100;
}

export function calculateHomeworkCompletionRate(statuses: StudentHomeworkStatus[], eventual = true): number {
  const assigned = statuses.filter(item => item.status !== 'EXCUSED');
  if (!assigned.length) return 0;
  const completed = assigned.filter(item => item.status === 'COMPLETED' || (eventual && item.status === 'MADE_UP')).length;
  return completed / assigned.length * 100;
}

export function calculateAverageScore(results: StudentAssessment[], assessments: Assessment[]): number {
  const byId = new Map(assessments.map(item => [item.id, item]));
  return average(results.flatMap(result => {
    const assessment = byId.get(result.assessmentId);
    return result.score === undefined || !assessment ? [] : [normalizeScore(result.score, assessment.maxScore)];
  }));
}

export const isPendingHomework = (status: StudentHomeworkStatus): boolean =>
  ['INCOMPLETE', 'NOT_SUBMITTED', 'DID_NOT_BRING', 'MAKEUP_REQUIRED'].includes(status.status) && !status.resolvedAt;

export function calculatePeriodImprovement(values: number[]): { first: number; last: number; difference: number } {
  if (!values.length) return { first: 0, last: 0, difference: 0 };
  const size = Math.max(1, Math.ceil(values.length / 3));
  const first = average(values.slice(0, size));
  const last = average(values.slice(-size));
  return { first, last, difference: last - first };
}

export function tasksForStudent(tasks: HomeworkTask[], statuses: StudentHomeworkStatus[], studentId: string): HomeworkTask[] {
  const ids = new Set(statuses.filter(item => item.studentId === studentId).map(item => item.taskId));
  return tasks.filter(task => ids.has(task.id));
}
