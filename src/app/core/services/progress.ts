import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { API_URL } from '../api';
import { Activity, CourseMapSubject, ProgressStats } from '../models/api.models';

@Injectable({ providedIn: 'root' })
export class ProgressService {
  private http = inject(HttpClient);

  readonly stats = signal<ProgressStats | null>(null);

  loadStats() {
    this.http.get<ProgressStats>(`${API_URL}/progress/stats`).subscribe(s => this.stats.set(s));
  }

  courseMap() {
    return this.http.get<CourseMapSubject[]>(`${API_URL}/progress/course-map`);
  }

  history(type = '', q = '') {
    let params = new HttpParams();
    if (type) params = params.set('type', type);
    if (q) params = params.set('q', q);
    return this.http.get<Activity[]>(`${API_URL}/progress/history`, { params });
  }
}
