import { Component, inject } from '@angular/core';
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
}