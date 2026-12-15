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
import { EMPTY, catchError, concatMap, finalize, from, tap } from 'rxjs';
import { apiErrorMessage } from '../../../../core/api';
import { CourseDocument, SubjectChoice } from '../../../../core/models/api.models';
import { AuthService } from '../../../../core/services/auth';
import { ChatService } from '../../../../core/services/chat';
import { CourseViewerService } from '../../../../core/services/course-viewer';
import { DocumentService } from '../../../../core/services/document';
import { ToastService } from '../../../../core/services/toast';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { SubjectPicker } from '../../components/subject-picker/subject-picker';

const ACCEPTED = ['.pdf', '.txt', '.md', '.docx', '.pptx'];
const MAX_MB = 25;
/* Nom donné par l'API aux cours dont la matière n'a pas été trouvée */
const UNSORTED = 'À classer';

@Component({
  selector: 'app-documents-page',
  standalone: true,
  imports: [NgIconComponent, FormsModule, DatePipe, RouterLink, EmptyState, SubjectPicker],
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
  uploadChoice = signal<SubjectChoice>({});
  /* Cours dont on change la matière */
  editing = signal('');
  editChoice = signal<SubjectChoice>({});
  unsorted = UNSORTED;
  hasUnsorted = computed(() => this.docService.documents().some(d => d.subject === UNSORTED));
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
    this.upload([...(e.dataTransfer?.files ?? [])]);
  }

  onFileSelected(input: HTMLInputElement) {
    this.upload([...(input.files ?? [])]);
    input.value = '';
  }

  upload(files: File[]) {
    const choice = this.uploadChoice();
    const name = choice.newSubject?.trim();
    if (choice.newSubject !== undefined && (!name || name.length < 2)) {
      this.toast.error("Donnez d'abord un nom à la nouvelle matière.");
      return;
    }
    const accepted = files.filter(file => this.isAccepted(file));
    if (!accepted.length) return;

    this.uploading.set(true);
    const sent: CourseDocument[] = [];
    /* L'un après l'autre : un refus n'arrête pas les suivants */
    from(accepted)
      .pipe(
        concatMap(file =>
          this.docService.upload(file, name ? { newSubject: name } : choice).pipe(
            tap(doc => sent.push(doc)),
            catchError(err => {
              this.toast.error(`« ${file.name} » : ${apiErrorMessage(err, "l'import a échoué.")}`);
              return EMPTY;
            }),
          ),
        ),
        finalize(() => this.uploading.set(false)),
      )
      .subscribe({
        complete: () => {
          if (!sent.length) return;
          this.toast.success(sent.length > 1 ? `${sent.length} cours importés, lecture en cours…` : `« ${sent[0].title} » importé, lecture en cours…`);
          /* La matière existe maintenant : l'import suivant la choisit dans la liste */
          if (name) this.uploadChoice.set({ subject: sent[0].subject });
        },
      });
  }

  private isAccepted(file: File): boolean {
    const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
    if (!ACCEPTED.includes(ext)) {
      this.toast.error(`« ${file.name} » : format non pris en charge. Formats acceptés : ${ACCEPTED.join(', ')}`);
      return false;
    }
    if (file.size > MAX_MB * 1024 * 1024) {
      this.toast.error(`« ${file.name} » est trop volumineux (${MAX_MB} Mo maximum).`);
      return false;
    }
    return true;
  }

  /* Même règle que l'API : celui qui a importé le cours, ou l'administration */
  canSort(doc: CourseDocument) {
    return this.auth.isAdmin() || doc.uploadedBy === this.auth.currentUser()?.id;
  }

  editSubject(doc: CourseDocument) {
    this.editChoice.set(doc.subject === UNSORTED ? {} : { subject: doc.subject });
    this.editing.set(doc.id);
  }

  saveSubject(doc: CourseDocument) {
    const { subject, newSubject } = this.editChoice();
    const name = newSubject?.trim();
    if (!subject && !name) {
      this.toast.error('Choisissez une matière, ou donnez un nom à la nouvelle.');
      return;
    }
    this.docService.setSubject(doc.id, name ? { newSubject: name } : { subject }).subscribe({
      next: updated => {
        this.editing.set('');
        this.toast.success(`« ${doc.title} » rangé dans « ${updated.subject} ».`);
      },
      error: err => this.toast.error(apiErrorMessage(err)),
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
