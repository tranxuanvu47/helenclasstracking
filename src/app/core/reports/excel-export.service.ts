import { Injectable } from '@angular/core';
import ExcelJS from 'exceljs';
import { StudentSummary } from '../models/domain.models';

export interface DetailRow { date:string; student:string; attendance?:string; lateMinutes?:number; earlyLeaveMinutes?:number; homeworkTask?:string; homeworkStatus?:string; assessmentType?:string; assessment?:string; score?:number|string; maxScore?:number|string; percentage?:number|string; studentNote?:string; classNote?:string; }
export interface ReportContext { className: string; studentName?: string; from: string; to: string; }

@Injectable({ providedIn: 'root' })
export class ExcelExportService {
  async exportReport(title: string, details: DetailRow[], summaries: StudentSummary[], context: ReportContext): Promise<void> {
    const workbook = new ExcelJS.Workbook(); workbook.creator = 'Helen Class Tracker'; workbook.created = new Date();
    this.addDetails(workbook, details);
    this.addSummary(workbook, title, summaries, context);
    await this.addCharts(workbook, summaries);
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = `${title.replace(/[^a-z0-9]+/gi,'-').toLowerCase()}.xlsx`; anchor.click(); URL.revokeObjectURL(url);
  }

  private addDetails(workbook: ExcelJS.Workbook, details: DetailRow[]): void {
    const sheet = workbook.addWorksheet('DETAILS', { views: [{ state: 'frozen', ySplit: 1 }] });
    sheet.columns = [{header:'Ngày',key:'date',width:13},{header:'Học sinh',key:'student',width:20},{header:'Chuyên cần',key:'attendance',width:15},{header:'Phút trễ',key:'lateMinutes',width:11},{header:'Phút về sớm',key:'earlyLeaveMinutes',width:13},{header:'Bài tập',key:'homeworkTask',width:24},{header:'Trạng thái bài tập',key:'homeworkStatus',width:20},{header:'Loại kiểm tra',key:'assessmentType',width:17},{header:'Bài kiểm tra',key:'assessment',width:22},{header:'Điểm',key:'score',width:12},{header:'Điểm tối đa',key:'maxScore',width:12},{header:'Phần trăm',key:'percentage',width:14},{header:'Ghi chú học sinh',key:'studentNote',width:30},{header:'Ghi chú lớp',key:'classNote',width:30}];
    sheet.addRows([...details].sort((a,b) => a.date.localeCompare(b.date) || a.student.localeCompare(b.student, 'vi')));
    sheet.autoFilter = { from: 'A1', to: 'N1' }; this.styleHeader(sheet.getRow(1));
    sheet.eachRow((row, index) => { row.alignment = { vertical: 'top', wrapText: true }; row.font = { ...row.font, name: 'Cambria', size: 11 }; if (index > 1 && index % 2 === 0) row.fill = { type:'pattern', pattern:'solid', fgColor:{argb:'FFFFF1E6'} }; });
  }

  private addSummary(workbook: ExcelJS.Workbook, title: string, summaries: StudentSummary[], context: ReportContext): void {
    const sheet = workbook.addWorksheet('SUMMARY', { views: [{ state: 'frozen', ySplit: 7 }] });
    sheet.addRow([title]); sheet.mergeCells('A1:N1'); sheet.getCell('A1').font = { name:'Cambria', bold:true, size:20, color:{argb:'FFFF5C00'} };
    sheet.addRow(['Lớp', context.className]); sheet.addRow(['Học sinh', context.studentName ?? 'Toàn lớp']); sheet.addRow(['Từ ngày', context.from]); sheet.addRow(['Đến ngày', context.to]); sheet.addRow([]);
    sheet.addRow(['Học sinh','Số buổi','Có mặt','Vắng','Chuyên cần %','Đi trễ','TB phút trễ','Bài đúng hạn %','Bài sau bổ sung %','Đang chờ','Từ vựng TB %','Quick Test TB %','Tất cả bài TB %','Điểm gần nhất %']);
    summaries.forEach(item => sheet.addRow([item.studentId,item.sessions,item.sessions-item.absent,item.absent,item.attendanceRate/100,item.late,item.averageLateMinutes,item.onTimeHomeworkRate/100,item.eventualHomeworkRate/100,item.pending,item.vocabularyAverage/100,item.quickTestAverage/100,(item.overallAssessmentAverage ?? 0)/100,(item.latestScore ?? 0)/100]));
    this.styleHeader(sheet.getRow(7)); ['E','H','I','K','L','M','N'].forEach(column => sheet.getColumn(column).numFmt = '0.0%');
    sheet.columns.forEach(column => column.width = 18); sheet.eachRow(row => { row.font = { ...row.font, name:'Cambria' }; row.alignment = { vertical:'top', wrapText:true }; });
  }

  private async addCharts(workbook: ExcelJS.Workbook, summaries: StudentSummary[]): Promise<void> {
    const sheet = workbook.addWorksheet('CHARTS'); sheet.getColumn('A').width = 2; for (let index=2; index<=18; index++) sheet.getColumn(index).width = 11;
    sheet.getCell('B2').value = 'Biểu đồ báo cáo'; sheet.getCell('B2').font = { name:'Cambria', bold:true, size:20, color:{argb:'FFFF5C00'} };
    if (!summaries.length || typeof document === 'undefined') { sheet.getCell('B4').value = 'Không có dữ liệu trong phạm vi báo cáo.'; return; }
    const charts = [
      { title:'Chuyên cần theo học sinh (%)', values:summaries.map(item => item.attendanceRate) },
      { title:'Hoàn thành bài tập sau bổ sung (%)', values:summaries.map(item => item.eventualHomeworkRate) },
      { title:'Điểm kiểm tra trung bình (%)', values:summaries.map(item => item.overallAssessmentAverage ?? 0) },
      { title:'Bài tập đang chờ', values:summaries.map(item => item.pending), max:Math.max(1,...summaries.map(item => item.pending)) },
    ];
    charts.forEach((chart, index) => {
      const image = workbook.addImage({ base64: renderBarChart(chart.title, summaries.map(item => item.studentId), chart.values, chart.max ?? 100), extension:'png' });
      const row = 4 + index * 18; sheet.addImage(image, { tl:{col:1,row:row-1}, ext:{width:760,height:300} });
    });
  }

  private styleHeader(row: ExcelJS.Row): void { row.eachCell(cell => { cell.font = { name:'Cambria', bold:true, color:{argb:'FFFFFFFF'} }; cell.fill = { type:'pattern', pattern:'solid', fgColor:{argb:'FFFF5C00'} }; cell.alignment = { vertical:'middle', horizontal:'center', wrapText:true }; }); }
}

function renderBarChart(title: string, labels: string[], values: number[], max: number): string {
  const canvas = document.createElement('canvas'); canvas.width = 1200; canvas.height = 470; const context = canvas.getContext('2d'); if (!context) return '';
  context.fillStyle = '#fffaf6'; context.fillRect(0,0,canvas.width,canvas.height); context.fillStyle = '#2d180d'; context.font = 'bold 28px Cambria'; context.fillText(title,45,45);
  const chartTop=80, chartBottom=390, chartLeft=70, chartRight=1160, width=(chartRight-chartLeft)/Math.max(1,labels.length);
  context.strokeStyle='#e8cdbb'; context.beginPath(); context.moveTo(chartLeft,chartBottom); context.lineTo(chartRight,chartBottom); context.stroke();
  values.forEach((value,index) => { const height=Math.max(0,Math.min(1,value/max))*(chartBottom-chartTop); const x=chartLeft+index*width+width*.18; context.fillStyle='#ff6a00'; context.fillRect(x,chartBottom-height,width*.64,height); context.fillStyle='#2d180d'; context.font='18px Cambria'; context.textAlign='center'; context.fillText(Number.isInteger(value)?String(value):value.toFixed(1),x+width*.32,chartBottom-height-8); context.save(); context.translate(x+width*.32,chartBottom+18); context.rotate(-.35); context.fillText(labels[index],0,0); context.restore(); });
  return canvas.toDataURL('image/png');
}
