import { Injectable, signal } from '@angular/core';
import { CourseDocument } from '../models/document.model';

@Injectable({
  providedIn: 'root'
})
export class DocumentService {
  documents = signal<CourseDocument[]>([
    {
      id: 'doc-1',
      title: 'Analyse_Maths_Ch1.pdf',
      subject: 'Mathématiques',
      pageCount: 14,
      uploadedAt: new Date(),
      status: 'indexed'
    },
    {
      id: 'doc-2',
      title: 'Physique_Thermodynamique.pdf',
      subject: 'Physique',
      pageCount: 28,
      uploadedAt: new Date(),
      status: 'indexed'
    }
  ]);

  uploadDocument(file: File, subject: string) {
    const newDoc: CourseDocument = {
      id: `doc-${Date.now()}`,
      title: file.name,
      subject: subject || 'Général',
      pageCount: Math.floor(Math.random() * 20) + 5,
      uploadedAt: new Date(),
      status: 'processing'
    };

    this.documents.update(docs => [newDoc, ...docs]);

    // Simulation de l'indexation RAG
    setTimeout(() => {
      this.documents.update(docs =>
        docs.map(d => (d.id === newDoc.id ? { ...d, status: 'indexed' } : d))
      );
    }, 2500);
  }

  deleteDocument(id: string) {
    this.documents.update(docs => docs.filter(d => d.id !== id));
  }
}