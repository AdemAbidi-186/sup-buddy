import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { 
  heroCpuChip, 
  heroEnvelope, 
  heroUserGroup, 
  heroArrowRightOnRectangle 
} from '@ng-icons/heroicons/outline';
import { AuthService } from '../../../../core/services/auth';

@Component({
  selector: 'app-login-page',
  standalone: true,
  imports: [FormsModule, RouterLink, NgIconComponent],
  providers: [
    provideIcons({ 
      heroCpuChip, 
      heroEnvelope, 
      heroUserGroup, 
      heroArrowRightOnRectangle 
    })
  ],
  templateUrl: './login-page.html',
  styleUrl: './login-page.scss'
})
export class LoginPage {
  email = 'alex@supbuddy.fr';
  selectedRole: 'student' | 'admin' = 'student';

  private authService = inject(AuthService);

  onLogin(): void {
    if (this.email) {
      this.authService.login(this.email, this.selectedRole);
    }
  }
}