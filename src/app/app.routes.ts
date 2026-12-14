import { Routes } from '@angular/router';
import { adminGuard, authGuard, guestGuard } from './core/guards/auth.guard';

export const routes: Routes = [
  /* Site public */
  {
    path: '',
    title: "Sup'Buddy — Révisez avec vos propres cours",
    loadComponent: () => import('./features/public/pages/home/home').then(m => m.Home),
  },
  {
    path: 'login',
    title: "Connexion · Sup'Buddy",
    canActivate: [guestGuard],
    loadComponent: () => import('./features/public/pages/login-page/login-page').then(m => m.LoginPage),
  },
  {
    path: 'register',
    title: "Inscription · Sup'Buddy",
    canActivate: [guestGuard],
    loadComponent: () => import('./features/public/pages/register-page/register-page').then(m => m.RegisterPage),
  },
  {
    path: 'contact',
    title: "Contact · Sup'Buddy",
    loadComponent: () => import('./features/public/pages/contact-page/contact-page').then(m => m.ContactPage),
  },

  /* Espace étudiant */
  {
    path: 'dashboard',
    title: "Tableau de bord · Sup'Buddy",
    canActivate: [authGuard],
    loadComponent: () => import('./features/dashboard/pages/dashboard-page/dashboard-page').then(m => m.DashboardPage),
  },
  {
    path: 'assistant',
    title: "Assistant · Sup'Buddy",
    canActivate: [authGuard],
    loadComponent: () => import('./features/assistant/pages/assistant-page/assistant-page').then(m => m.AssistantPage),
  },
  {
    path: 'documents',
    title: "Mes cours · Sup'Buddy",
    canActivate: [authGuard],
    loadComponent: () => import('./features/documents/pages/documents-page/documents-page').then(m => m.DocumentsPage),
  },
  {
    path: 'study',
    title: "S'entraîner · Sup'Buddy",
    canActivate: [authGuard],
    loadComponent: () => import('./features/study/pages/study-page/study-page').then(m => m.StudyPage),
  },
  {
    path: 'analytics',
    title: "Progression · Sup'Buddy",
    canActivate: [authGuard],
    loadComponent: () => import('./features/analytics/pages/analytics-page/analytics-page').then(m => m.AnalyticsPage),
  },
  {
    path: 'history',
    title: "Historique · Sup'Buddy",
    canActivate: [authGuard],
    loadComponent: () => import('./features/history/pages/history-page/history-page').then(m => m.HistoryPage),
  },
  {
    path: 'profile',
    title: "Mon profil · Sup'Buddy",
    canActivate: [authGuard],
    loadComponent: () => import('./features/profile/pages/profile-page/profile-page').then(m => m.ProfilePage),
  },
  {
    path: 'admin',
    title: "Administration · Sup'Buddy",
    canActivate: [authGuard, adminGuard],
    loadComponent: () => import('./features/admin/pages/admin-page/admin-page').then(m => m.AdminPage),
  },
  { path: '**', redirectTo: '' },
];
