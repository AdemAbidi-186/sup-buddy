import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { heroArrowPath, heroEnvelope, heroPencilSquare, heroServerStack, heroSwatch, heroTrash, heroUsers } from '@ng-icons/heroicons/outline';
import { apiErrorMessage } from '../../../../core/api';
import { AdminUser, ContactMessage, Role, Subject, SystemStatus } from '../../../../core/models/api.models';
import { AdminService } from '../../../../core/services/admin';
import { AuthService } from '../../../../core/services/auth';
import { DocumentService } from '../../../../core/services/document';
import { ToastService } from '../../../../core/services/toast';
import { AiSettings } from '../../components/ai-settings/ai-settings';
import { AssistantSettings } from '../../components/assistant-settings/assistant-settings';

type Tab = 'users' | 'subjects' | 'messages' | 'system';

@Component({
  selector: 'app-admin-page',
  standalone: true,
  imports: [NgIconComponent, DatePipe, FormsModule, ReactiveFormsModule, AiSettings, AssistantSettings],
  providers: [provideIcons({ heroUsers, heroSwatch, heroEnvelope, heroServerStack, heroTrash, heroArrowPath, heroPencilSquare })],
  templateUrl: './admin-page.html',
  styleUrl: './admin-page.scss',
})
export class AdminPage implements OnInit {
  private admin = inject(AdminService);
  private toast = inject(ToastService);
  auth = inject(AuthService);
  docs = inject(DocumentService);

  tab = signal<Tab>('users');
  users = signal<AdminUser[]>([]);
  messages = signal<ContactMessage[]>([]);
  status = signal<SystemStatus | null>(null);

  subjectForm = inject(FormBuilder).nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(60)]],
    color: ['#2f5d8a', Validators.required],
  });

  ngOnInit() {
    this.admin.users().subscribe(u => this.users.set(u));
    this.admin.contactMessages().subscribe(m => this.messages.set(m));
    this.docs.loadSubjects();
    this.refreshStatus();
  }

  refreshStatus() {
    this.admin.status().subscribe(s => this.status.set(s));
  }

  setRole(user: AdminUser, role: Role) {
    this.admin.setRole(user.id, role).subscribe({
      next: () => {
        this.users.update(list => list.map(u => (u.id === user.id ? { ...u, role } : u)));
        this.toast.success(`${user.fullName} est maintenant ${role === 'admin' ? 'administrateur' : 'étudiant'}.`);
      },
      error: err => this.toast.error(apiErrorMessage(err)),
    });
  }

  removeUser(user: AdminUser) {
    if (!confirm(`Supprimer le compte de ${user.fullName} et toutes ses données ? Cette action est définitive.`)) return;
    this.admin.removeUser(user.id).subscribe({
      next: () => {
        this.users.update(list => list.filter(u => u.id !== user.id));
        this.toast.success('Compte supprimé.');
      },
      error: err => this.toast.error(apiErrorMessage(err)),
    });
  }

  addSubject() {
    if (this.subjectForm.invalid) {
      this.subjectForm.markAllAsTouched();
      return;
    }
    const { name, color } = this.subjectForm.getRawValue();
    this.admin.createSubject(name, color).subscribe({
      next: s => {
        this.docs.subjects.update(list => [...list, s]);
        this.subjectForm.reset({ name: '', color: '#2f5d8a' });
        this.toast.success(`Matière « ${s.name} » ajoutée.`);
      },
      error: err => this.toast.error(apiErrorMessage(err)),
    });
  }

  renameSubject(subject: Subject) {
    const name = prompt('Nouveau nom (celui d’une autre matière : les deux sont fusionnées)', subject.name)?.trim();
    if (!name || name === subject.name) return;
    this.admin.renameSubject(subject.id, name).subscribe({
      next: s => {
        this.docs.loadSubjects();
        this.toast.success(s.id === subject.id ? `Matière renommée en « ${s.name} ».` : `« ${subject.name} » fusionnée avec « ${s.name} ».`);
      },
      error: err => this.toast.error(apiErrorMessage(err)),
    });
  }

  removeSubject(id: string, name: string) {
    if (!confirm(`Supprimer la matière « ${name} » ? Les documents existants la conservent.`)) return;
    this.admin.removeSubject(id).subscribe({
      next: () => this.docs.subjects.update(list => list.filter(s => s.id !== id)),
      error: err => this.toast.error(apiErrorMessage(err)),
    });
  }

  uptime(seconds: number) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    return h ? `${h} h ${m} min` : `${m} min`;
  }
}
