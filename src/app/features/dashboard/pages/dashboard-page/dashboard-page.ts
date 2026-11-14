import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { 
  heroBookOpen, 
  heroCpuChip, 
  heroAcademicCap, 
  heroFire,
  heroChatBubbleLeftRight,
  heroArrowRight,
  heroChartBar
} from '@ng-icons/heroicons/outline';
import { AuthService } from '../../../../core/services/auth';
import { DocumentService } from '../../../../core/services/document';

@Component({
  selector: 'app-dashboard-page',
  standalone: true,
  imports: [RouterLink, NgIconComponent],
  providers: [
    provideIcons({
      heroBookOpen,
      heroCpuChip,
      heroAcademicCap,
      heroFire,
      heroChatBubbleLeftRight,
      heroArrowRight,
      heroChartBar
    })
  ],
  templateUrl: './dashboard-page.html',
  styleUrl: './dashboard-page.scss'
})
export class DashboardPage {
  authService = inject(AuthService);
  docService = inject(DocumentService);

  mastery = 84;
  today = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  firstName = computed(() => this.authService.currentUser()?.fullName?.split(' ')[0] ?? '');
}