import { Routes } from '@angular/router';

export const routes: Routes = [
  { path:'dashboard',loadComponent:()=>import('./features/dashboard/dashboard.component').then(m=>m.DashboardComponent) },
  { path:'classes',loadComponent:()=>import('./features/classes/classes.component').then(m=>m.ClassesComponent) },
  { path:'classes/:classId',loadComponent:()=>import('./features/classes/class-detail.component').then(m=>m.ClassDetailComponent) },
  { path:'classes/:classId/session/:date',loadComponent:()=>import('./features/sessions/daily-session.component').then(m=>m.DailySessionComponent) },
  { path:'classes/:classId/students',loadComponent:()=>import('./features/students/roster.component').then(m=>m.RosterComponent) },
  { path:'classes/:classId/students/:studentId',loadComponent:()=>import('./features/students/student-profile.component').then(m=>m.StudentProfileComponent) },
  { path:'reports',loadComponent:()=>import('./features/reports/reports.component').then(m=>m.ReportsComponent) },
  { path:'settings/google',loadComponent:()=>import('./features/settings/settings.component').then(m=>m.SettingsComponent) },
  { path:'settings/data',loadComponent:()=>import('./features/settings/settings.component').then(m=>m.SettingsComponent) },
  { path:'',pathMatch:'full',redirectTo:'dashboard' },{ path:'**',redirectTo:'dashboard' }
];
