import { Component, signal } from '@angular/core';

export interface UserAdmin {
  id: string;
  fullName: string;
  email: string;
  role: 'student' | 'admin';
  status: 'active' | 'suspended';
}

@Component({
  selector: 'app-user-management',
  standalone: true,
  template: `
    <div class="admin-card">
      <h3>Gestion des Utilisateurs</h3>
      <div class="table-container">
        <table>
          <thead>
            <tr>
              <th>Nom</th>
              <th>Email</th>
              <th>Rôle</th>
              <th>Statut</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            @for (user of users(); track user.id) {
              <tr>
                <td><strong>{{ user.fullName }}</strong></td>
                <td>{{ user.email }}</td>
                <td>
                  <span class="role-badge" [class.admin]="user.role === 'admin'">{{ user.role }}</span>
                </td>
                <td>
                  <span class="status-pill" [class.active]="user.status === 'active'">{{ user.status }}</span>
                </td>
                <td>
                  <button class="btn-toggle" (click)="toggleStatus(user.id)">
                    {{ user.status === 'active' ? 'Suspendre' : 'Réactiver' }}
                  </button>
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </div>
  `,
  styles: [`
    .admin-card {
      background: var(--surface-card);
      padding: 1.5rem;
      border-radius: 0.75rem;
      border: 1px solid var(--border-subtle);
      margin-bottom: 1.5rem;

      h3 { margin-top: 0; margin-bottom: 1rem; font-size: 1.1rem; }

      table {
        width: 100%;
        border-collapse: collapse;
        text-align: left;

        th, td { padding: 0.75rem 1rem; border-bottom: 1px solid var(--surface-sunken); }
        th { background: var(--bg-main); font-size: 0.85rem; color: var(--text-muted); }
      }

      .role-badge {
        font-size: 0.75rem;
        padding: 0.2rem 0.5rem;
        border-radius: 0.25rem;
        background: var(--border-subtle);
        color: var(--text-muted);
        &.admin { background: var(--primary-light); color: var(--primary); font-weight: 600; }
      }

      .status-pill {
        font-size: 0.75rem;
        padding: 0.2rem 0.5rem;
        border-radius: 999px;
        background: var(--danger-light);
        color: var(--danger-ink);
        &.active { background: var(--success-light); color: var(--success); }
      }

      .btn-toggle {
        background: transparent;
        border: 1px solid var(--border-strong);
        padding: 0.3rem 0.6rem;
        border-radius: 0.375rem;
        cursor: pointer;
        font-size: 0.8rem;
        &:hover { background: var(--bg-main); }
      }
    }
  `]
})
export class UserManagement {
  users = signal<UserAdmin[]>([
    { id: 'u1', fullName: 'Alexandre Dupont', email: 'alex@supbuddy.fr', role: 'student', status: 'active' },
    { id: 'u2', fullName: 'Admin SupBuddy', email: 'admin@supbuddy.fr', role: 'admin', status: 'active' },
    { id: 'u3', fullName: 'Sophie Martin', email: 'sophie@supbuddy.fr', role: 'student', status: 'suspended' }
  ]);

  toggleStatus(id: string) {
    this.users.update(list =>
      list.map(u => (u.id === id ? { ...u, status: u.status === 'active' ? 'suspended' : 'active' } : u))
    );
  }
}