import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DocumentService } from '../../../../core/services/document';

@Component({
  selector: 'app-doc-upload',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="upload-card">
      <h3>Importer un cours (PDF)</h3>
      <div class="form-group">
        <label>Matière :</label>
        <input type="text" [(ngModel)]="subject" placeholder="ex: Algèbre, Physique..." />
      </div>
      
      <div class="drop-zone" (click)="fileInput.click()">
        <p>Cliquez pour choisir un fichier PDF</p>
        <input #fileInput type="file" (change)="onFileSelected($event)" accept=".pdf" hidden />
      </div>
    </div>
  `,
  styles: [`
    .upload-card {
      background: white;
      padding: 1.5rem;
      border-radius: 0.75rem;
      border: 1px solid #e2e8f0;
      margin-bottom: 1.5rem;

      h3 { margin-top: 0; margin-bottom: 1rem; font-size: 1.1rem; }
      
      .form-group {
        margin-bottom: 1rem;
        input {
          width: 100%;
          padding: 0.5rem 0.75rem;
          border: 1px solid #cbd5e1;
          border-radius: 0.375rem;
          margin-top: 0.25rem;
        }
      }

      .drop-zone {
        border: 2px dashed #4f46e5;
        border-radius: 0.5rem;
        padding: 2rem;
        text-align: center;
        background: #f8fafc;
        cursor: pointer;
        color: #4f46e5;
        font-weight: 500;
        transition: background 0.2s;

        &:hover { background: #e0e7ff; }
      }
    }
  `]
})
export class DocUpload {
  private docService = inject(DocumentService);
  subject = '';

  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files[0]) {
      this.docService.uploadDocument(input.files[0], this.subject);
      this.subject = '';
      input.value = '';
    }
  }
}