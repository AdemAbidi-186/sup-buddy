import { HttpClient } from '@angular/common/http';
import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { API_URL } from '../api';
import { Session, User } from '../models/api.models';

const STORAGE_KEY = 'supbuddy.session';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);
  private isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly token = signal<string | null>(null);
  readonly currentUser = signal<User | null>(null);
  readonly isLoggedIn = computed(() => this.currentUser() !== null);
  readonly isAdmin = computed(() => this.currentUser()?.role === 'admin');

  constructor() {
    const saved = this.read();
    if (saved) {
      this.token.set(saved.token);
      this.currentUser.set(saved.user);
      /* Rafraîchit le profil (série de jours, rôle) sans bloquer l'affichage.
         Différé : l'intercepteur injecte ce service, qui doit d'abord finir sa construction. */
      queueMicrotask(() =>
        this.http.get<User>(`${API_URL}/users/me`).subscribe({ next: user => this.store({ token: saved.token, user }), error: () => {} }),
      );
    }
  }

  getToken() {
    return this.token();
  }

  login(email: string, password: string): Observable<Session> {
    return this.http.post<Session>(`${API_URL}/auth/login`, { email, password }).pipe(tap(s => this.store(s)));
  }

  register(fullName: string, email: string, password: string): Observable<Session> {
    return this.http.post<Session>(`${API_URL}/auth/register`, { fullName, email, password }).pipe(tap(s => this.store(s)));
  }

  updateProfile(fullName: string): Observable<User> {
    return this.http.patch<User>(`${API_URL}/users/me`, { fullName }).pipe(tap(user => this.store({ token: this.token()!, user })));
  }

  /* L'API renvoie une nouvelle session ; celles des autres appareils sont fermées */
  changePassword(currentPassword: string, newPassword: string): Observable<Session> {
    return this.http.post<Session>(`${API_URL}/auth/password`, { currentPassword, newPassword }).pipe(tap(s => this.store(s)));
  }

  deleteAccount(password: string): Observable<void> {
    return this.http.delete<void>(`${API_URL}/auth/account`, { body: { password } }).pipe(tap(() => this.logout()));
  }

  logout() {
    this.token.set(null);
    this.currentUser.set(null);
    if (this.isBrowser) {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        /* stockage indisponible : rien à effacer */
      }
    }
    this.router.navigate(['/login']);
  }

  private store(session: Session) {
    this.token.set(session.token);
    this.currentUser.set(session.user);
    if (!this.isBrowser) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    } catch {
      /* navigation privée : la session reste valable jusqu'au rechargement */
    }
  }

  private read(): Session | null {
    if (!this.isBrowser) return null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Session) : null;
    } catch {
      return null;
    }
  }
}
