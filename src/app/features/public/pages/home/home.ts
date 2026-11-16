import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PublicShell } from '../../../../shared/components/public-shell/public-shell';
import { ApertureExplainerComponent } from '../../../../shared/components/aperture-explainer/aperture-explainer.component';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { 
  heroFolderOpen, 
  heroCpuChip, 
  heroAcademicCap, 
  heroChatBubbleLeftRight, 
  heroDocumentPlus,
  heroBookOpen
} from '@ng-icons/heroicons/outline';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [RouterLink, NgIconComponent, PublicShell, ApertureExplainerComponent],
  providers: [
    provideIcons({
      heroFolderOpen,
      heroCpuChip,
      heroAcademicCap,
      heroChatBubbleLeftRight,
      heroDocumentPlus,
      heroBookOpen
    })
  ],
  templateUrl: './home.html',
  styleUrl: './home.scss'
})
export class Home {}