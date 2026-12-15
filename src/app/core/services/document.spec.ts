import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { CourseDocument } from '../models/api.models';
import { DocumentService } from './document';

const doc = (extra: Partial<CourseDocument>) => ({ id: 'd1', title: 'TD.pdf', subject: 'À classer', status: 'indexed', ...extra }) as CourseDocument;

describe('DocumentService', () => {
  let service: DocumentService;
  let http: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(DocumentService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  const upload = (choice: Parameters<DocumentService['upload']>[1], answer: CourseDocument) => {
    service.upload(new File(['x'], 'TD.pdf'), choice).subscribe();
    const request = http.expectOne(r => r.method === 'POST');
    request.flush(answer);
    return request.request.body as FormData;
  };

  it('suit la recherche de la matière, puis recharge les matières une fois le cours classé', () => {
    const body = upload({}, doc({ sorting: 'running' }));
    expect(body.has('subject') || body.has('newSubject')).toBe(false);

    vi.advanceTimersByTime(2000);
    http.expectOne(r => r.url.endsWith('/documents')).flush([doc({ subject: 'Statistiques', sorting: 'auto' })]);
    http.expectOne(r => r.url.endsWith('/subjects')).flush([{ id: 's', name: 'Statistiques', color: '#000' }]);
    expect(service.subjects().map(s => s.name)).toEqual(['Statistiques']);

    /* Plus rien à attendre : l'API n'est plus interrogée */
    vi.advanceTimersByTime(10000);
  });

  it('envoie la nouvelle matière et la fait apparaître dans la liste', () => {
    const body = upload({ newSubject: 'Théorie des graphes' }, doc({ subject: 'Théorie des graphes' }));
    expect(body.get('newSubject')).toBe('Théorie des graphes');
    http.expectOne(r => r.url.endsWith('/subjects')).flush([]);
  });
});
