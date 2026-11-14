import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '../api';
import { SearchResults } from '../models/api.models';

export const CONTACT_SUBJECTS = ['Question générale', 'Problème technique', 'Suggestion', 'Partenariat'];

/* Appels ponctuels sans état partagé : recherche globale et formulaire de contact */
@Injectable({ providedIn: 'root' })
export class PublicApiService {
  private http = inject(HttpClient);

  search(q: string) {
    return this.http.get<SearchResults>(`${API_URL}/search`, { params: new HttpParams().set('q', q) });
  }

  contact(message: { name: string; email: string; subject: string; message: string }) {
    return this.http.post<{ id: string; receivedAt: string }>(`${API_URL}/contact`, message);
  }
}
