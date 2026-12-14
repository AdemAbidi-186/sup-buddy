import { Component, ElementRef, OnInit, effect, inject, input, signal, viewChild } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import {
  heroArrowDownTray,
  heroBookOpen,
  heroChatBubbleLeftRight,
  heroMagnifyingGlass,
  heroPaperAirplane,
  heroPlus,
  heroSparkles,
  heroStop,
  heroTrash,
  heroUser,
} from '@ng-icons/heroicons/outline';
import { ChatService } from '../../../../core/services/chat';
import { DocumentService } from '../../../../core/services/document';
import { ToastService } from '../../../../core/services/toast';
import { UiSoundService } from '../../../../core/services/ui-sound';
import { RichText } from '../../../../shared/components/rich-text/rich-text';
import { SourceDrawer } from '../../components/source-drawer/source-drawer';

const SUGGESTIONS = [
  "Comment calcule-t-on l'ouverture numérique d'une fibre ?",
  'Quelles sont les phases de CRISP-DM ?',
  'Que dit le critère de Nyquist ?',
  'Comment calculer la trésorerie nette ?',
];

@Component({
  selector: 'app-assistant-page',
  standalone: true,
  imports: [NgIconComponent, SourceDrawer, FormsModule, DatePipe, RichText],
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
    const id = this.c();
    if (id) this.chat.open(id);
  }

  async send(text = this.draft()) {
    const content = text.trim();
    if (content.length < 2 || this.chat.isGenerating()) return;
    this.draft.set('');
    /* Vidé directement : la liaison [value] ne voit pas de changement si le brouillon n'a pas encore été rendu */
    const box = this.questionBox()?.nativeElement;
    if (box) box.value = '';
    this.sound.play('send');

    try {
      await this.chat.send(content);
      this.sound.play('receive');
    } catch (err) {
      this.toast.error(err instanceof Error ? err.message : "L'assistant n'a pas pu répondre.");
    }
  }

  /* Arrête la génération ; la réponse partielle est conservée par l'API */
  stop() {
    this.chat.abort();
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
