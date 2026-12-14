import { Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, input, linkedSignal, signal, untracked, viewChild } from '@angular/core';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { heroArrowDownTray, heroChevronLeft, heroChevronRight, heroMagnifyingGlassMinus, heroMagnifyingGlassPlus, heroXMark } from '@ng-icons/heroicons/outline';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { firstValueFrom } from 'rxjs';
import { apiErrorMessage } from '../../../core/api';
import { CoursePage } from '../../../core/models/api.models';
import { CoursePageTarget, CourseViewerService } from '../../../core/services/course-viewer';
import { DocumentService } from '../../../core/services/document';
import { Highlight, drawPage, openPdf } from './pdf-page';

const ZOOMS = [1, 1.5, 2, 3];
/* Largeur de la page sans zoom, comme dans la feuille de style */
const PAGE_WIDTH = 900;

/*
 * Cours ouvert à la page citée. Un PDF importé s'affiche tel quel, avec le passage surligné ;
 * les autres formats et les cours de démonstration affichent le texte de la page.
 */
@Component({
  selector: 'app-course-viewer',
  standalone: true,
  imports: [NgIconComponent],
  providers: [
    provideIcons({ heroArrowDownTray, heroChevronLeft, heroChevronRight, heroMagnifyingGlassMinus, heroMagnifyingGlassPlus, heroXMark }),
  ],
  templateUrl: './course-viewer.html',
  styleUrl: './course-viewer.scss',
})
export class CourseViewer {
  viewer = inject(CourseViewerService);
  private docs = inject(DocumentService);

  target = input.required<CoursePageTarget>();

  private dialogRef = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private bodyRef = viewChild.required<ElementRef<HTMLElement>>('body');
  private canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('canvas');

  page = linkedSignal(() => this.target().page);
  info = signal<CoursePage | null>(null);
  pdf = signal<PDFDocumentProxy | null>(null);
  highlights = signal<Highlight[]>([]);
  loading = signal(true);
  error = signal('');
  /* PDF illisible par le navigateur : le texte de la page prend le relais */
  fileError = signal('');
  zoomStep = signal(0);

  maxZoom = ZOOMS.length - 1;
  zoom = computed(() => ZOOMS[this.zoomStep()]);
  pageCount = computed(() => this.pdf()?.numPages ?? this.info()?.pageCount ?? 0);
  onCitedPage = computed(() => this.page() === this.target().page);
  paragraphs = computed(() => this.info()?.text.split('\n\n').filter(Boolean) ?? []);

  private blob?: Blob;
  private drawing?: RenderTask;
  /* Numéros de la dernière demande : une réponse plus ancienne est ignorée */
  private loadId = 0;
  private drawId = 0;

  constructor() {
    afterNextRender(() => this.dialogRef().nativeElement.showModal());

    effect(() => {
      const { documentId } = this.target();
      const page = this.page();
      untracked(() => this.load(documentId, page));
    });

    effect(() => {
      const pdf = this.pdf();
      const canvas = this.canvasRef()?.nativeElement;
      const page = this.page();
      const zoom = this.zoom();
      if (pdf && canvas) untracked(() => this.draw(pdf, canvas, page, zoom));
    });

    inject(DestroyRef).onDestroy(() => {
      this.loadId++;
      this.drawId++;
      this.drawing?.cancel();
      void this.pdf()?.loadingTask.destroy();
    });
  }

  go(page: number) {
    if (Number.isInteger(page) && page >= 1 && page <= this.pageCount()) this.page.set(page);
  }

  /* Remet le vrai numéro dans le champ si la page demandée n'existe pas */
  goFrom(field: HTMLInputElement) {
    this.go(field.valueAsNumber);
    field.value = String(this.page());
  }

  /* Agrandie, la page défile : les flèches gardent alors leur rôle habituel */
  onKeydown(e: KeyboardEvent) {
    if (e.target instanceof HTMLInputElement || this.zoomStep() > 0) return;
    if (e.key === 'ArrowLeft') this.go(this.page() - 1);
    else if (e.key === 'ArrowRight') this.go(this.page() + 1);
  }

  async download() {
    const info = this.info();
    if (!info) return;
    try {
      const url = URL.createObjectURL(await this.file(info.documentId));
      Object.assign(document.createElement('a'), { href: url, download: info.title }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (err) {
      this.fileError.set(apiErrorMessage(err, 'Le téléchargement a échoué.'));
    }
  }

  private async load(documentId: string, page: number) {
    const id = ++this.loadId;
    const isCurrent = () => id === this.loadId;
    this.loading.set(true);
    this.highlights.set([]);
    try {
      const info = await firstValueFrom(this.docs.page(documentId, page));
      if (!isCurrent()) return;
      this.info.set(info);
      if (info.isPdf && !this.pdf() && !this.fileError()) await this.openFile(documentId, isCurrent);
    } catch (err) {
      if (isCurrent()) this.error.set(apiErrorMessage(err, "Ce cours n'a pas pu être ouvert."));
    }
    /* Pour un PDF, l'attente prend fin une fois la page dessinée */
    if (isCurrent() && !this.pdf()) this.loading.set(false);
  }

  private async openFile(documentId: string, isCurrent: () => boolean) {
    try {
      const pdf = await openPdf(await (await this.file(documentId)).arrayBuffer());
      if (isCurrent()) this.pdf.set(pdf);
      else void pdf.loadingTask.destroy();
    } catch {
      if (isCurrent()) this.fileError.set("Le PDF n'a pas pu être affiché : voici le texte de la page.");
    }
  }

  private async file(documentId: string) {
    return (this.blob ??= await firstValueFrom(this.docs.file(documentId)));
  }

  private async draw(pdf: PDFDocumentProxy, canvas: HTMLCanvasElement, page: number, zoom: number) {
    const id = ++this.drawId;
    const isCurrent = () => id === this.drawId;
    const body = this.bodyRef().nativeElement;
    this.drawing?.cancel();
    this.loading.set(true);
    try {
      const highlights = await drawPage(pdf, {
        canvas,
        page: Math.min(page, pdf.numPages),
        width: Math.min(PAGE_WIDTH, body.clientWidth) * zoom,
        passage: this.onCitedPage() ? this.target().text : undefined,
        isCurrent,
        onStart: task => (this.drawing = task),
      });
      if (!highlights) return;
      this.highlights.set(highlights);
      this.loading.set(false);
      setTimeout(() => body.querySelector('.highlight')?.scrollIntoView({ block: 'center' }));
    } catch {
      /* Un dessin annulé échoue aussi : seul le dernier compte */
      if (!isCurrent()) return;
      this.pdf.set(null);
      this.fileError.set("Cette page n'a pas pu être affichée : voici son texte.");
      this.loading.set(false);
    }
  }
}
