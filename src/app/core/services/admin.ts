import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '../api';
import { AdminUser, AiSettings, AssistantSettings, AssistantSettingsView, ContactMessage, Role, Subject, SystemStatus, User } from '../models/api.models';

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

  renameSubject(id: string, name: string) {
    return this.http.patch<Subject>(`${API_URL}/subjects/${id}`, { name });
  }

  assistantSettings() {
    return this.http.get<AssistantSettingsView>(`${API_URL}/admin/assistant`);
  }

  saveAssistantSettings(values: Partial<AssistantSettings>) {
    return this.http.put<AssistantSettingsView>(`${API_URL}/admin/assistant`, values);
  }

  aiSettings() {
    return this.http.get<AiSettings>(`${API_URL}/admin/ai`);
  }

  aiModels(provider: string, apiKey: string) {
    return this.http.post<{ models: string[] }>(`${API_URL}/admin/ai/models`, { provider, apiKey });
  }

  saveAiSettings(provider: string, apiKey: string, model: string) {
    return this.http.put<AiSettings>(`${API_URL}/admin/ai`, { provider, apiKey, model });
  }

  useLocalAi() {
    return this.http.delete<AiSettings>(`${API_URL}/admin/ai`);
  }

  removeSubject(id: string) {
    return this.http.delete<void>(`${API_URL}/subjects/${id}`);
  }
}
