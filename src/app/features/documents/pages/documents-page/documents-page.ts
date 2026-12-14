import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import {
  heroArrowPath,
  heroArrowUpTray,
  heroChatBubbleLeftRight,
  heroCheckCircle,
  heroDocumentText,
  heroExclamationTriangle,
  heroMagnifyingGlass,
  heroQueueList,
  heroTrash,
} from '@ng-icons/heroicons/outline';
import { apiErrorMessage } from '../../../../core/api';
import { CourseDocument } from '../../../../core/models/api.models';
import { AuthService } from '../../../../core/services/auth';
import { ChatService } from '../../../../core/services/chat';
import { CourseViewerService } from '../../../../core/services/course-viewer';
import { DocumentService } from '../../../../core/services/document';
import { ToastService } from '../../../../core/services/toast';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';

const ACCEPTED = ['.pdf', '.txt', '.md', '.docx', '.pptx'];
const MAX_MB = 25;

@Component({
  selector: 'app-documents-page',
  standalone: true,
  imports: [NgIconComponent, FormsModule, DatePipe, RouterLink, EmptyState],
  providers: [
    provideIcons({
      heroArrowUpTray,
      heroCheckCircle,
      heroArrowPath,
      heroTrash,
      heroDocumentText,
      heroMagnifyingGlass,
      heroChatBubbleLeftRight,
      heroQueueList,
      heroExclamationTriangle,
    }),
  ],
  templateUrl: './documents-page.html',
  styleUrl: './documents-page.scss',
})
export class DocumentsPage implements OnInit {
  docService = inject(DocumentService);
  auth = inject(AuthService);
  viewer = inject(CourseViewerService);
  private chat = inject(ChatService);
  private router = inject(Router);
  private toast = inject(ToastService);

  /* ?q= pré-remplit le filtre (liens depuis la recherche globale et les sources) */
  q = input<string>();

  accept = ACCEPTED.join(',');
  maxMb = MAX_MB;
  search = signal('');
  subjectFilter = signal('');
  uploadSubject = signal('');
  dragging = signal(false);
  uploading = signal(false);

  filtered = computed(() => {
    const q = this.search().toLowerCase().trim();
    return this.docService
      .documents()
      .filter(d => !this.subjectFilter() || d.subject === this.subjectFilter())
      .filter(d => !q || d.title.toLowerCase().includes(q));
  });

  ngOnInit() {
    this.search.set(this.q() ?? '');
    this.docService.load();
    this.docService.loadSubjects();
  }

  onDrop(e: DragEvent) {
    e.preventDefault();
    this.dragging.set(false);
    const file = e.dataTransfer?.files[0];
    if (file) this.upload(file);
  }

  onFileSelected(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (file) this.upload(file);
    input.value = '';
  }

  upload(file: File) {
    const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
    if (!ACCEPTED.includes(ext)) {
      this.toast.error(`Format non pris en charge. Formats acceptés : ${ACCEPTED.join(', ')}`);
      return;
    }
    if (file.size > MAX_MB * 1024 * 1024) {
      this.toast.error(`Fichier trop volumineux (${MAX_MB} Mo maximum).`);
      return;
    }
    if (!this.uploadSubject()) {
      this.toast.error("Choisissez d'abord la matière du cours.");
      return;
    }
    this.uploading.set(true);
    this.docService.upload(file, this.uploadSubject()).subscribe({
      next: doc => {
        this.uploading.set(false);
        this.toast.success(`« ${doc.title} » importé, lecture en cours…`);
      },
      error: err => {
        this.uploading.set(false);
        this.toast.error(apiErrorMessage(err, "L'import a échoué."));
      },
    });
  }

  ask(doc: CourseDocument) {
    this.chat.newConversation();
    this.chat.activeScope.set(doc.id);
    this.router.navigate(['/assistant']);
  }

  retry(doc: CourseDocument) {
    this.docService.retry(doc.id).subscribe({ error: err => this.toast.error(apiErrorMessage(err)) });
  }

  remove(doc: CourseDocument) {
    if (!confirm(`Supprimer « ${doc.title} » de la bibliothèque ? Ses passages ne seront plus cités.`)) return;
    this.docService.remove(doc.id).subscribe({
      next: () => this.toast.success('Document supprimé.'),
      error: err => this.toast.error(apiErrorMessage(err)),
    });
  }

  size(bytes: number) {
    return bytes < 1024 * 1024
      ? `${Math.max(1, Math.round(bytes / 1024))} Ko`
      : `${(bytes / 1024 / 1024).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`;
  }

  resetFilters() {
    this.search.set('');
    this.subjectFilter.set('');
  }
}
