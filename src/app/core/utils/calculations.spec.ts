import { describe, expect, it } from 'vitest';
import { calculateAttendanceRate, calculateHomeworkCompletionRate, calculatePeriodImprovement, normalizeScore } from './calculations';
import { AttendanceRecord, StudentHomeworkStatus } from '../models/domain.models';
const stamp={id:'1',createdAt:'2026-01-01',updatedAt:'2026-01-01'};
describe('report calculations',()=>{
  it('normalizes scores with different denominators',()=>{expect(normalizeScore(18,20)).toBe(90);expect(normalizeScore(42,49)).toBeCloseTo(85.714,2);expect(normalizeScore(4,0)).toBe(0)});
  it('counts late and early leave as attended',()=>{const records=['PRESENT','LATE','EARLY_LEAVE','ABSENT'].map((status,i)=>({...stamp,id:String(i),sessionId:String(i),studentId:'s',status})) as AttendanceRecord[];expect(calculateAttendanceRate(records)).toBe(75)});
  it('separates on-time and eventual homework rates',()=>{const values=['COMPLETED','MADE_UP','INCOMPLETE','EXCUSED'].map((status,i)=>({...stamp,id:String(i),taskId:String(i),studentId:'s',status})) as StudentHomeworkStatus[];expect(calculateHomeworkCompletionRate(values,false)).toBeCloseTo(33.333);expect(calculateHomeworkCompletionRate(values,true)).toBeCloseTo(66.666)});
  it('calculates first versus last period improvement',()=>{expect(calculatePeriodImprovement([60,70,80,90])).toEqual({first:65,last:85,difference:20})});
});
