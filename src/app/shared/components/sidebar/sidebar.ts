import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { 
  heroChartBarSquare, 
  heroCpuChip, 
  heroFolderOpen, 
  heroAcademicCap, 
  heroArrowTrendingUp, 
  heroShieldCheck,
  heroArrowRightOnRectangle
} from '@ng-icons/heroicons/outline';
import { AuthService } from '../../../core/services/auth';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, NgIconComponent],
  providers: [
    provideIcons({ 
      heroChartBarSquare, 
      heroCpuChip, 
      heroFolderOpen, 
      heroAcademicCap, 
      heroArrowTrendingUp, 
      heroShieldCheck,
      heroArrowRightOnRectangle
    })
  ],
  template: `
    <aside class="app-sidebar">
      <div class="brand">
        <div class="logo-box">
          <span class="logo-text">Sup'Buddy</span>
          <span class="version-tag">RAG v1.0</span>
        </div>
      </div>

      <nav class="nav-menu">
        <div class="menu-label">MENU PRINCIPAL</div>
        
        <a routerLink="/dashboard" routerLinkActive="active">
          <ng-icon name="heroChartBarSquare" class="icon"></ng-icon>
          <span class="label">Tableau de bord</span>
        </a>

        <a routerLink="/assistant" routerLinkActive="active">
          <ng-icon name="heroCpuChip" class="icon"></ng-icon>
          <span class="label">Assistant AI (RAG)</span>
        </a>

        <a routerLink="/documents" routerLinkActive="active">
          <ng-icon name="heroFolderOpen" class="icon"></ng-icon>
          <span class="label">Cours & Documents</span>
        </a>

        <a routerLink="/study" routerLinkActive="active">
          <ng-icon name="heroAcademicCap" class="icon"></ng-icon>
          <span class="label">Quiz & Flashcards</span>
        </a>

        <a routerLink="/analytics" routerLinkActive="active">
          <ng-icon name="heroArrowTrendingUp" class="icon"></ng-icon>
          <span class="label">Progression</span>
        </a>

        @if (authService.isAdmin()) {
          <div class="menu-label admin-section">SYSTEME</div>
          <a routerLink="/admin" routerLinkActive="active" class="admin-link">
            <ng-icon name="heroShieldCheck" class="icon"></ng-icon>
            <span class="label">Administration</span>
          </a>
        }
      </nav>

      <div class="sidebar-footer">
        <div class="user-card">
          <div class="avatar-circle">
            {{ authService.currentUser()?.fullName?.charAt(0) || 'U' }}
          </div>
          <div class="user-details">
            <span class="name">{{ authService.currentUser()?.fullName }}</span>
            <span class="email">{{ authService.currentUser()?.email }}</span>
          </div>
        </div>
        <button class="logout-btn" (click)="authService.logout()" title="Déconnexion">
          <ng-icon name="heroArrowRightOnRectangle"></ng-icon>
        </button>
      </div>
    </aside>
  `,
  styles: [`
    .app-sidebar {
      width: 260px;
      height: 100vh;
      background: #0f172a;
      color: #f8fafc;
      display: flex;
      flex-direction: column;
      padding: 1.5rem 1rem;
      box-sizing: border-box;
      border-right: 1px solid rgba(255, 255, 255, 0.08);

      .brand {
        padding: 0 0.5rem 1.5rem 0.5rem;
        border-bottom: 1px solid rgba(255, 255, 255, 0.08);
        margin-bottom: 1.25rem;

        .logo-box {
          display: flex;
          align-items: center;
          justify-content: space-between;

          .logo-text {
            font-size: 1.3rem;
            font-weight: 800;
            background: linear-gradient(135deg, #a5b4fc 0%, #6366f1 100%);
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
          }

          .version-tag {
            font-size: 0.65rem;
            font-weight: 700;
            background: rgba(99, 102, 241, 0.2);
            color: #a5b4fc;
            padding: 0.15rem 0.45rem;
            border-radius: 999px;
            border: 1px solid rgba(165, 180, 252, 0.25);
          }
        }
      }

      .nav-menu {
        display: flex;
        flex-direction: column;
        gap: 0.3rem;
        flex: 1;

        .menu-label {
          font-size: 0.68rem;
          font-weight: 700;
          color: #475569;
          letter-spacing: 0.05em;
          padding: 0.75rem 0.75rem 0.35rem 0.75rem;

          &.admin-section {
            margin-top: 1rem;
            border-top: 1px dashed rgba(255, 255, 255, 0.08);
            padding-top: 1rem;
          }
        }

        a {
          display: flex;
          align-items: center;
          gap: 0.75rem;
          padding: 0.7rem 0.85rem;
          color: #94a3b8;
          text-decoration: none;
          font-size: 0.9rem;
          font-weight: 500;
          border-radius: var(--radius-md);
          transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);

          .icon { 
            font-size: 1.25rem; 
            display: flex;
            align-items: center;
          }

          &:hover {
            color: #ffffff;
            background: rgba(255, 255, 255, 0.05);
            transform: translateX(4px);
          }

          &.active {
            color: #ffffff;
            background: var(--primary-gradient);
            box-shadow: 0 4px 14px rgba(79, 70, 229, 0.4);
            font-weight: 600;
          }
        }
      }

      .sidebar-footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding-top: 1rem;
        border-top: 1px solid rgba(255, 255, 255, 0.08);

        .user-card {
          display: flex;
          align-items: center;
          gap: 0.65rem;
          overflow: hidden;

          .avatar-circle {
            width: 36px;
            height: 36px;
            border-radius: 50%;
            background: var(--primary-gradient);
            color: white;
            display: flex;
            align-items: center;
            justify-content: center;
            font-weight: 700;
            font-size: 0.9rem;
            flex-shrink: 0;
            box-shadow: 0 2px 8px rgba(99, 102, 241, 0.4);
          }

          .user-details {
            display: flex;
            flex-direction: column;
            overflow: hidden;

            .name {
              font-size: 0.82rem;
              font-weight: 600;
              color: #f8fafc;
              white-space: nowrap;
              overflow: hidden;
              text-overflow: ellipsis;
            }

            .email {
              font-size: 0.7rem;
              color: #64748b;
              white-space: nowrap;
              overflow: hidden;
              text-overflow: ellipsis;
            }
          }
        }

        .logout-btn {
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: var(--radius-sm);
          padding: 0.45rem;
          cursor: pointer;
          color: #94a3b8;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 1.1rem;
          transition: all 0.2s;

          &:hover { 
            background: rgba(239, 68, 68, 0.2); 
            color: #ef4444;
          }
        }
      }
    }
  `]
})
export class Sidebar {
  authService = inject(AuthService);
}