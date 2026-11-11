import { Injectable, signal } from '@angular/core';
import { ChatMessage, Citation } from '../models/chat.model';

@Injectable({
  providedIn: 'root'
})
export class ChatService {
  activeScope = signal<string>('all');
  selectedCitation = signal<Citation | null>(null);
  isGenerating = signal<boolean>(false);

  messages = signal<ChatMessage[]>([
    {
      id: '1',
      sender: 'assistant',
      content: 'Bonjour ! Je suis votre assistant Sup\'Buddy RAG. Posez-moi une question sur vos cours indexés ou sélectionnez un document spécifique.',
      timestamp: new Date()
    }
  ]);

  sendMessage(content: string) {
    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      sender: 'user',
      content,
      timestamp: new Date()
    };

    this.messages.update(prev => [...prev, userMsg]);
    this.isGenerating.set(true);

    setTimeout(() => {
      const isMath = content.toLowerCase().includes('math') || content.toLowerCase().includes('matrice') || content.toLowerCase().includes('convergence');
      
      const assistantMsg: ChatMessage = {
        id: (Date.now() + 1).toString(),
        sender: 'assistant',
        content: isMath 
          ? `D'après le cours de Mathématiques, la convergence uniforme garantit la continuité de la fonction limite. Voici un extrait clé du théorème.`
          : `Selon le document d'étude, les principes fondamentaux s'appliquent à tous les systèmes fermés.`,
        sources: [
          { 
            documentName: isMath ? 'Analyse_Maths_Ch1.pdf' : 'Physique_Thermodynamique.pdf', 
            pageNumber: isMath ? 4 : 12, 
            highlightedText: isMath 
              ? 'Théorème 2.1: Si (fn) converge uniformément vers f sur I, et si chaque fn est continue, alors f est continue sur I.' 
              : 'Énoncé du Premier Principe: ΔU = W + Q où U représente l\'énergie interne.' 
          }
        ],
        timestamp: new Date()
      };
      
      this.messages.update(prev => [...prev, assistantMsg]);
      this.isGenerating.set(false);
    }, 1500);
  }

  inspectCitation(citation: Citation) {
    this.selectedCitation.set(citation);
  }

  closeCitationDrawer() {
    this.selectedCitation.set(null);
  }
}