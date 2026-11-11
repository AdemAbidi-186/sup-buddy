import { Injectable, signal, computed } from '@angular/core';
import { Router } from '@angular/router';
import { User } from '../models/user.model';

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  currentUser = signal<User | null>({
    id: 'u1',
    fullName: 'Alexandre Dupont',
    email: 'alex@supbuddy.fr',
    role: 'student',
    streakDays: 5
  });

  isLoggedIn = computed(() => this.currentUser() !== null);
  isAdmin = computed(() => this.currentUser()?.role === 'admin');

  constructor(private router: Router) {}

  login(email: string, role: 'student' | 'admin' = 'student') {
    this.currentUser.set({
      id: role === 'admin' ? 'u2' : 'u1',
      fullName: role === 'admin' ? 'Admin SupBuddy' : 'Alexandre Dupont',
      email,
      role,
      streakDays: 5
    });
    this.router.navigate(['/dashboard']);
  }

  logout() {
    this.currentUser.set(null);
    this.router.navigate(['/login']);
  }
}