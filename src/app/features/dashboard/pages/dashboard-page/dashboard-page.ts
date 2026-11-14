import { Component, OnInit, computed, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import {
  heroAcademicCap,
  heroArrowRight,
  heroBookOpen,
  heroChartBar,
  heroChatBubbleLeftRight,
  heroRectangleStack,
} from '@ng-icons/heroicons/outline';
import { ACTIVITY_LABELS } from '../../../../core/models/api.models';
import { AuthService } from '../../../../core/services/auth';
import { DocumentService } from '../../../../core/services/document';
import { ProgressService } from '../../../../core/services/progress';

@Component({
  selector: 'app-dashboard-page',
  standalone: true,
  imports: [RouterLink, NgIconComponent, DatePipe],
  providers: [provideIcons({ heroBookOpen, heroAcademicCap, heroChatBubbleLeftRight, heroArrowRight, heroChartBar, heroRectangleStack })],
  templateUrl: './dashboard-page.html',
  styleUrl: './dashboard-page.scss',
})
export class DashboardPage implements OnInit {
  authService = inject(AuthService);
  docService = inject(DocumentService);
  progress = inject(ProgressService);

  activityLabels = ACTIVITY_LABELS;
  today = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  firstName = computed(() => this.authService.currentUser()?.fullName?.split(' ')[0] ?? '');

  stats = this.progress.stats;
  /* Hauteur relative des barres de la semaine */
  weekMax = computed(() => Math.max(30, ...(this.stats()?.weeklyActivity.map(d => d.minutes) ?? [])));
  weekTotal = computed(() => this.stats()?.weeklyActivity.reduce((n, d) => n + d.minutes, 0) ?? 0);

  ngOnInit() {
    this.progress.loadStats();
    this.docService.load();
  }
}
