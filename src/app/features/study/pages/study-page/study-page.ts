import { Component, OnInit, inject, input, linkedSignal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { heroAcademicCap, heroClipboardDocumentCheck, heroLightBulb, heroQueueList, heroRectangleStack } from '@ng-icons/heroicons/outline';
import { DocumentService } from '../../../../core/services/document';
import { ExamSolver } from '../../components/exam-solver/exam-solver';
import { Flashcards } from '../../components/flashcards/flashcards';
import { MockExam } from '../../components/mock-exam/mock-exam';
import { QuizQcm } from '../../components/quiz-qcm/quiz-qcm';
import { SummaryGenerator } from '../../components/summary-generator/summary-generator';

type Tab = 'quiz' | 'flashcards' | 'exam' | 'summary' | 'solver';

const TABS: Array<{ id: Tab; label: string; icon: string }> = [
  { id: 'quiz', label: 'QCM', icon: 'heroAcademicCap' },
  { id: 'flashcards', label: 'Flashcards', icon: 'heroRectangleStack' },
  { id: 'exam', label: 'Examen blanc', icon: 'heroClipboardDocumentCheck' },
  { id: 'summary', label: 'Fiche de synthèse', icon: 'heroQueueList' },
  { id: 'solver', label: 'Résolution guidée', icon: 'heroLightBulb' },
];

@Component({
  selector: 'app-study-page',
  standalone: true,
  imports: [NgIconComponent, FormsModule, QuizQcm, Flashcards, MockExam, SummaryGenerator, ExamSolver],
  providers: [provideIcons({ heroAcademicCap, heroRectangleStack, heroClipboardDocumentCheck, heroQueueList, heroLightBulb })],
  templateUrl: './study-page.html',
  styleUrl: './study-page.scss',
})
export class StudyPage implements OnInit {
  docs = inject(DocumentService);
  private router = inject(Router);

  /* Paramètres d'URL : ?tab=…&subject=…&doc=… */
  tab = input<Tab>();
  subject = input<string>();
  doc = input<string>();

  tabs = TABS;
  activeTab = linkedSignal<Tab>(() => (TABS.some(t => t.id === this.tab()) ? this.tab()! : 'quiz'));
  activeSubject = linkedSignal(() => this.subject() ?? '');

  ngOnInit() {
    this.docs.loadSubjects();
    this.docs.load();
  }

  /* Garde l'onglet dans l'URL pour que le lien soit partageable et que « retour » fonctionne */
  setTab(tab: Tab) {
    this.activeTab.set(tab);
    this.router.navigate([], { queryParams: { tab }, queryParamsHandling: 'merge', replaceUrl: true });
  }
}
