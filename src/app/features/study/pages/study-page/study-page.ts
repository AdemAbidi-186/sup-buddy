import { Component, inject } from '@angular/core';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { 
  heroAcademicCap, 
  heroRectangleStack, 
  heroSparkles 
} from '@ng-icons/heroicons/outline';
import { StudyService } from '../../../../core/services/study';
import { QuizQcm} from '../../components/quiz-qcm/quiz-qcm';
import { Flashcards } from '../../components/flashcards/flashcards';

@Component({
  selector: 'app-study-page',
  standalone: true,
  imports: [NgIconComponent, QuizQcm, Flashcards],
  providers: [
    provideIcons({
      heroAcademicCap,
      heroRectangleStack,
      heroSparkles
    })
  ],
  templateUrl: './study-page.html',
  styleUrl: './study-page.scss'
})
export class StudyPage {
  studyService = inject(StudyService);
  activeTab: 'quiz' | 'flashcards' = 'quiz';

  setTab(tab: 'quiz' | 'flashcards'): void {
    this.activeTab = tab;
  }
}