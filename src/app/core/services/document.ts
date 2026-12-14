import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { API_URL } from '../api';
import { CourseDocument, CoursePage, Subject } from '../models/api.models';

@Injectable({ providedIn: 'root' })
export class DocumentService {
  private http = inject(HttpClient);
  private pollTimer?: ReturnType<typeof setTimeout>;

  readonly documents = signal<CourseDocument[]>([]);
  readonly subjects = signal<Subject[]>([]);
  readonly loading = signal(false);
  readonly indexedCount = computed(() => this.documents().filter(d => d.status === 'indexed').length);

  load() {
    this.loading.set(true);
    this.http.get<CourseDocument[]>(`${API_URL}/documents`).subscribe({
      next: docs => {
        this.documents.set(docs);
        this.loading.set(false);
        this.watchIndexing();
      },
      error: () => this.loading.set(false),
    });
  }

  loadSubjects() {
    this.http.get<Subject[]>(`${API_URL}/subjects`).subscribe(s => this.subjects.set(s));
  }

  upload(file: File, subject: string): Observable<CourseDocument> {
    const body = new FormData();
    body.append('file', file);
    body.append('subject', subject);
    return this.http.post<CourseDocument>(`${API_URL}/documents`, body).pipe(
      tap(doc => {
        this.documents.update(docs => [doc, ...docs]);
        this.watchIndexing();
      }),
    );
  }

  page(id: string, page: number) {
    return this.http.get<CoursePage>(`${API_URL}/documents/${id}/pages/${page}`);
  }

  file(id: string) {
    return this.http.get(`${API_URL}/documents/${id}/file`, { responseType: 'blob' });
  }

  /* Relance la lecture d'un cours en échec */
  retry(id: string): Observable<CourseDocument> {
    return this.http.post<CourseDocument>(`${API_URL}/documents/${id}/retry`, {}).pipe(
      tap(doc => {
        this.documents.update(docs => docs.map(d => (d.id === id ? doc : d)));
        this.watchIndexing();
      }),
    );
  }

  remove(id: string): Observable<void> {
    return this.http.delete<void>(`${API_URL}/documents/${id}`).pipe(tap(() => this.documents.update(docs => docs.filter(d => d.id !== id))));
  }

  search(q: string, subject?: string): Observable<CourseDocument[]> {
    let params = new HttpParams().set('q', q);
    if (subject) params = params.set('subject', subject);
    return this.http.get<CourseDocument[]>(`${API_URL}/documents`, { params });
  }

  /* Tant qu'un document est en cours d'indexation, on recharge la liste toutes les 2 s */
  private watchIndexing() {
    clearTimeout(this.pollTimer);
    if (!this.documents().some(d => d.status === 'processing')) return;
    this.pollTimer = setTimeout(
      () => this.http.get<CourseDocument[]>(`${API_URL}/documents`).subscribe(docs => {
        this.documents.set(docs);
        this.watchIndexing();
      }),
      2000,
    );
  }
}
