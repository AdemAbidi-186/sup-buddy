import { Component, ElementRef, OnInit, effect, inject, input, signal, viewChild } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import {
  heroArrowDownTray,
  heroBookOpen,
  heroChatBubbleLeftRight,
  heroCommandLine,
  heroGlobeAlt,
  heroLightBulb,
  heroPhoto,
  heroWrenchScrewdriver,
  heroXMark,
  heroMagnifyingGlass,
  heroPaperAirplane,
  heroPlus,
  heroSparkles,
  heroStop,
  heroTrash,
  heroUser,
} from '@ng-icons/heroicons/outline';
import { ChatMessage } from '../../../../core/models/api.models';
import { isPython, parseBlocks } from '../../../../core/rich-text';
import { apiErrorMessage } from '../../../../core/api';
import { ChatService } from '../../../../core/services/chat';
import { DocumentService } from '../../../../core/services/document';
import { ToastService } from '../../../../core/services/toast';
import { UiSoundService } from '../../../../core/services/ui-sound';
import { RichText } from '../../../../shared/components/rich-text/rich-text';
import { ChatImage } from '../../components/chat-image/chat-image';
import { SourceDrawer } from '../../components/source-drawer/source-drawer';
import { toJpeg } from './image';

const SUGGESTIONS = [
  "Comment calcule-t-on l'ouverture numérique d'une fibre ?",
  'Quelles sont les phases de CRISP-DM ?',
  'Que dit le critère de Nyquist ?',
  'Comment calculer la trésorerie nette ?',
];

@Component({
  selector: 'app-assistant-page',
  standalone: true,
  imports: [NgIconComponent, SourceDrawer, FormsModule, DatePipe, RichText, ChatImage],
  providers: [
    provideIcons({
      heroSparkles,
      heroPaperAirplane,
      heroBookOpen,
      heroUser,
      heroPlus,
      heroTrash,
      heroArrowDownTray,
      heroChatBubbleLeftRight,
      heroStop,
      heroMagnifyingGlass,
      heroGlobeAlt,
      heroLightBulb,
      heroPhoto,
      heroXMark,
      heroCommandLine,
      heroWrenchScrewdriver,
    }),
  ],
  templateUrl: './assistant-page.html',
  styleUrl: './assistant-page.scss',
})
export class AssistantPage implements OnInit {
  chat = inject(ChatService);
  docs = inject(DocumentService);
  private toast = inject(ToastService);
  private sound = inject(UiSoundService);

  /* ?c=<id> ouvre une conversation (lien depuis la recherche ou l'historique) */
  c = input<string>();

  suggestions = SUGGESTIONS;
  draft = signal('');
  showHistory = signal(false);
  /* Image jointe à la prochaine question, déjà réduite en JPEG */
  image = signal<string | null>(null);
  /* Code à exécuter, affiché en entier avant l'accord */
  pendingRun = signal<{ messageId: string; block: number; code: string } | null>(null);
  busy = signal(false);
  private runDialog = viewChild<ElementRef<HTMLDialogElement>>('runDialog');
  private messageList = viewChild<ElementRef<HTMLElement>>('messageList');
  private questionBox = viewChild<ElementRef<HTMLTextAreaElement>>('questionBox');

  constructor() {
    /* Fait défiler vers le dernier message à chaque nouvel échange */
    effect(() => {
      this.chat.messages();
      this.chat.isGenerating();
      const el = this.messageList()?.nativeElement;
      if (el) setTimeout(() => el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }));
    });
  }

  ngOnInit() {
    this.docs.load();
    this.docs.loadSubjects();
    this.chat.loadConversations().subscribe();
    this.chat.loadFeatures();
    const id = this.c();
    if (id) this.chat.open(id);
  }

  async send(text = this.draft()) {
    const image = this.image();
    /* Une image seule : on demande de l'expliquer */
    const content = text.trim() || (image ? 'Explique cette image.' : '');
    if (content.length < 2 || this.chat.isGenerating()) return;
    this.draft.set('');
    this.image.set(null);
    /* Vidé directement : la liaison [value] ne voit pas de changement si le brouillon n'a pas encore été rendu */
    const box = this.questionBox()?.nativeElement;
    if (box) box.value = '';
    this.sound.play('send');

    try {
      await this.chat.send(content, image ?? undefined);
      this.sound.play('receive');
    } catch (err) {
      this.toast.error(err instanceof Error ? err.message : "L'assistant n'a pas pu répondre.");
    }
  }

  /* Arrête la génération ; la réponse partielle est conservée par l'API */
  stop() {
    this.chat.abort();
  }

  onFile(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) this.attach(file);
  }

  onPaste(e: ClipboardEvent) {
    const file = [...(e.clipboardData?.files ?? [])].find(f => f.type.startsWith('image/'));
    if (!file) return;
    e.preventDefault();
    this.attach(file);
  }

  onDrop(e: DragEvent) {
    const file = [...(e.dataTransfer?.files ?? [])].find(f => f.type.startsWith('image/'));
    if (!file) return;
    e.preventDefault();
    this.attach(file);
  }

  private async attach(file: File) {
    if (!file.type.startsWith('image/')) {
      this.toast.error('Seules les images sont acceptées (PNG, JPEG, WebP).');
      return;
    }
    try {
      this.image.set(await toJpeg(file));
    } catch {
      this.toast.error("Cette image n'a pas pu être lue.");
    }
  }

  /* « Exécuter… » sous un bloc Python : administrateur, exécution permise, réponse enregistrée */
  canRun(msg: ChatMessage): boolean {
    return this.chat.features().python && msg.sender === 'assistant' && !!this.chat.active() && !msg.id.startsWith('local-') && !msg.run;
  }

  askRun(msg: ChatMessage, block: number) {
    const code = parseBlocks(msg.content).filter(isPython)[block];
    if (code?.kind !== 'code') return;
    this.pendingRun.set({ messageId: msg.id, block, code: code.text });
    this.runDialog()?.nativeElement.showModal();
  }

  run() {
    const pending = this.pendingRun();
    if (!pending) return;
    this.busy.set(true);
    this.runDialog()?.nativeElement.close();
    this.chat.runCode(pending.messageId, pending.block).subscribe({
      next: () => this.busy.set(false),
      error: err => {
        this.busy.set(false);
        this.toast.error(apiErrorMessage(err, "L'exécution a échoué."));
      },
    });
  }

  fix(msg: ChatMessage) {
    this.busy.set(true);
    this.chat.fixCode(msg.id).subscribe({
      next: () => this.busy.set(false),
      error: err => {
        this.busy.set(false);
        this.toast.error(apiErrorMessage(err, "Aucune correction n'a pu être proposée."));
      },
    });
  }

  onKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      this.send();
    }
  }

  open(id: string) {
    this.chat.open(id);
    this.showHistory.set(false);
  }

  newConversation() {
    this.chat.newConversation();
    this.showHistory.set(false);
  }

  remove(id: string, title: string) {
    if (!confirm(`Supprimer la conversation « ${title} » ?`)) return;
    this.chat.remove(id).subscribe(() => this.toast.success('Conversation supprimée.'));
  }

  export() {
    const c = this.chat.active();
    if (!c) return;
    this.chat.exportMarkdown(c.id).subscribe(md => {
      const url = URL.createObjectURL(new Blob([md], { type: 'text/markdown' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: `${c.title.replace(/[^\p{L}\d]+/gu, '_')}.md` });
      a.click();
      URL.revokeObjectURL(url);
    });
  }
}
