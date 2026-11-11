import { Routes } from '@angular/router';
import { authGuard, adminGuard } from './core/guards/auth.guard';

export const routes: Routes = [
  { 
    path: '', 
    loadComponent: () => import('./features/public/pages/home/home').then(m => m.Home) 
  },
  { 
    path: 'login', 
    loadComponent: () => import('./features/public/pages/login-page/login-page').then(m => m.LoginPage) 
  },
  { 
    path: 'dashboard', 
    canActivate: [authGuard],
    loadComponent: () => import('./features/dashboard/pages/dashboard-page/dashboard-page').then(m => m.DashboardPage) 
  },
  { 
    path: 'assistant', 
    canActivate: [authGuard],
    loadComponent: () => import('./features/assistant/pages/assistant-page/assistant-page').then(m => m.AssistantPage) 
  },
  { 
    path: 'documents', 
    canActivate: [authGuard],
    loadComponent: () => import('./features/documents/pages/documents-page/documents-page').then(m => m.DocumentsPage) 
  },
  { 
    path: 'study', 
    canActivate: [authGuard],
    loadComponent: () => import('./features/study/pages/study-page/study-page').then(m => m.StudyPage) 
  },
  { 
    path: 'analytics', 
    canActivate: [authGuard],
    loadComponent: () => import('./features/analytics/pages/analytics-page/analytics-page').then(m => m.AnalyticsPage) 
  },
  { 
    path: 'history', 
    canActivate: [authGuard],
    loadComponent: () => import('./features/history/pages/history-page/history-page').then(m => m.HistoryPage) 
  },
  { 
    path: 'admin', 
    canActivate: [authGuard, adminGuard],
    loadComponent: () => import('./features/admin/pages/admin-page/admin-page').then(m => m.AdminPage) 
  },
  { path: '**', redirectTo: '' }
];