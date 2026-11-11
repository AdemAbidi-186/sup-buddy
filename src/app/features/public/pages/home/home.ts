import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { 
  heroFolderOpen, 
  heroCpuChip, 
  heroAcademicCap, 
  heroChatBubbleLeftRight, 
  heroDocumentPlus,
  heroSparkles
} from '@ng-icons/heroicons/outline';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [RouterLink, NgIconComponent],
  providers: [
    provideIcons({
      heroFolderOpen,
      heroCpuChip,
      heroAcademicCap,
      heroChatBubbleLeftRight,
      heroDocumentPlus,
      heroSparkles
    })
  ],
  templateUrl: './home.html',
  styleUrl: './home.scss'
})
export class Home {}