import { Component, inject } from '@angular/core';
import { NgIconComponent } from '@ng-icons/core';
import { AuthService } from '../../../core/services/auth';

@Component({
  selector: 'app-navbar-public',
  standalone: true,
  imports: [NgIconComponent],
  templateUrl: './navbar-public.html',
  styleUrl: './navbar-public.scss'
})
export class NavbarPublic {
  authService = inject(AuthService);
}