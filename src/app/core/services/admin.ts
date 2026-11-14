import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '../api';
import { AdminUser, ContactMessage, Role, Subject, SystemStatus, User } from '../models/api.models';

@Injectable({ providedIn: 'root' })
export class AdminService {
  private http = inject(HttpClient);

  users() {
    return this.http.get<AdminUser[]>(`${API_URL}/admin/users`);
  }

  setRole(id: string, role: Role) {
    return this.http.patch<User>(`${API_URL}/admin/users/${id}`, { role });
  }

  removeUser(id: string) {
    return this.http.delete<void>(`${API_URL}/admin/users/${id}`);
  }

  status() {
    return this.http.get<SystemStatus>(`${API_URL}/admin/status`);
  }

  contactMessages() {
    return this.http.get<ContactMessage[]>(`${API_URL}/admin/contact-messages`);
  }

  createSubject(name: string, color: string) {
    return this.http.post<Subject>(`${API_URL}/subjects`, { name, color });
  }

  removeSubject(id: string) {
    return this.http.delete<void>(`${API_URL}/subjects/${id}`);
  }
}
