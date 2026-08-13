export type IsoDate = string;
export type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'EARLY_LEAVE';
export type HomeworkStatus = 'COMPLETED' | 'INCOMPLETE' | 'NOT_SUBMITTED' | 'DID_NOT_BRING' | 'EXCUSED' | 'MAKEUP_REQUIRED' | 'MADE_UP';
export type HomeworkCategory = 'WORKBOOK' | 'WORKSHEET' | 'VOCABULARY' | 'LISTENING' | 'READING' | 'WRITING' | 'SPEAKING' | 'VIDEO' | 'GRAMMAR' | 'OTHER';
export type AssessmentType = 'VOCAB' | 'QUICK_TEST' | 'SPELLING' | 'LISTENING' | 'READING' | 'WRITING' | 'SPEAKING' | 'OTHER';

export interface Entity { id: string; createdAt: string; updatedAt: string; }
export interface ClassModel extends Entity { code: string; name: string; description?: string; active: boolean; googleSheetId?: number; }
export interface Term extends Entity { classId: string; name: string; level?: string; startDate: IsoDate; endDate?: IsoDate; active: boolean; }
export interface Student extends Entity { displayName: string; aliases: string[]; note?: string; }
export interface Enrollment extends Entity { studentId: string; classId: string; startDate: IsoDate; endDate?: IsoDate; status: 'ACTIVE' | 'PAUSED' | 'LEFT'; }
export interface ClassSession extends Entity { classId: string; termId: string; date: IsoDate; topic?: string; lesson?: string; classNote?: string; }
export interface AttendanceRecord extends Entity { sessionId: string; studentId: string; status: AttendanceStatus; lateMinutes?: number; earlyLeaveMinutes?: number; reason?: string; note?: string; }
export interface HomeworkTask extends Entity { sessionId: string; title: string; category: HomeworkCategory; unit?: string; note?: string; }
export interface StudentHomeworkStatus extends Entity { taskId: string; studentId: string; status: HomeworkStatus; note?: string; resolvedAt?: string; resolvedSessionId?: string; }
export interface Assessment extends Entity { sessionId: string; type: AssessmentType; title: string; maxScore: number; note?: string; }
export interface StudentAssessment extends Entity { assessmentId: string; studentId: string; score?: number; status: 'DONE' | 'ABSENT' | 'NOT_TESTED' | 'RETAKE_REQUIRED' | 'RETAKEN'; note?: string; }
export interface StudentNote extends Entity { sessionId: string; studentId: string; category: 'ACADEMIC' | 'BEHAVIOR' | 'POSITIVE' | 'MATERIAL' | 'GENERAL'; text: string; }

export interface SyncQueueItem extends Entity { entityType: StoreName; entityId: string; operation: 'UPSERT' | 'DELETE'; attempts: number; lastError?: string; }
export interface SyncConflict extends Entity { entityType: StoreName; entityId: string; localUpdatedAt: string; remoteUpdatedAt: string; resolution: 'LOCAL' | 'REMOTE'; }
export type StoreName = 'classes' | 'terms' | 'students' | 'enrollments' | 'sessions' | 'attendance' | 'homeworkTasks' | 'homeworkStatus' | 'assessments' | 'assessmentResults' | 'notes';

export interface PendingHomework { task: HomeworkTask; status: StudentHomeworkStatus; student: Student; session: ClassSession; daysOverdue: number; }
export interface StudentSummary { studentId: string; sessions: number; attendanceRate: number; absent: number; late: number; averageLateMinutes: number; onTimeHomeworkRate: number; eventualHomeworkRate: number; pending: number; vocabularyAverage: number; quickTestAverage: number; overallAssessmentAverage?: number; latestScore?: number; }
export interface SheetEventRecord { recordId: string; sessionId: string; date: string; termId: string; studentId: string; studentNameSnapshot: string; eventType: 'SESSION' | 'ATTENDANCE' | 'HOMEWORK' | 'ASSESSMENT' | 'STUDENT_NOTE'; category?: string; title?: string; status?: string; value?: number; maxValue?: number; minutes?: number; reason?: string; note?: string; relatedRecordId?: string; createdAt: string; updatedAt: string; deletedAt?: string; }
