import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { ProfilePage } from './profile-page';

describe('ProfilePage', () => {
  let http: HttpTestingController;
  let page: ProfilePage;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ProfilePage);
    fixture.detectChanges();
    page = fixture.componentInstance;
    http.expectOne('/api/progress/stats');
  });

  afterEach(() => http.verify());

  it('n’envoie pas un mot de passe trop faible ou mal confirmé', () => {
    page.passwordForm.setValue({ current: 'ancien123', next: 'sanschiffre', confirm: 'sanschiffre' });
    page.savePassword();
    page.passwordForm.setValue({ current: 'ancien123', next: 'nouveau123', confirm: 'nouveau124' });
    page.savePassword();
    expect(page.mismatch()).toBe(true);
  });

  it('garde la saisie et explique pourquoi l’API refuse', () => {
    page.passwordForm.setValue({ current: 'faux', next: 'nouveau123', confirm: 'nouveau123' });
    page.savePassword();
    http.expectOne('/api/auth/password').flush({ message: 'Mot de passe actuel incorrect' }, { status: 400, statusText: 'Bad Request' });
    expect(page.passwordError()).toBe('Mot de passe actuel incorrect');
    expect(page.passwordForm.value.next).toBe('nouveau123');
  });
});
