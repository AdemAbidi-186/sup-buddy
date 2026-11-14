import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { authInterceptor } from '../interceptors/auth.interceptor';
import { Session } from '../models/api.models';
import { AuthService } from './auth';

const session: Session = {
  token: 'jeton-de-test',
  user: { id: 'u1', fullName: 'Étudiant Démo', email: 'demo@supbuddy.tn', role: 'student', streakDays: 3, createdAt: '', lastActiveAt: '' },
};

describe('AuthService', () => {
  let auth: AuthService;
  let http: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting()],
    });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('ouvre la session après une connexion réussie', () => {
    auth.login('demo@supbuddy.tn', 'demo1234').subscribe();
    const req = http.expectOne('/api/auth/login');
    expect(req.request.body).toEqual({ email: 'demo@supbuddy.tn', password: 'demo1234' });
    req.flush(session);

    expect(auth.isLoggedIn()).toBe(true);
    expect(auth.isAdmin()).toBe(false);
    expect(JSON.parse(localStorage.getItem('supbuddy.session')!).token).toBe('jeton-de-test');
  });

  it("ajoute le jeton aux requêtes suivantes grâce à l'intercepteur", () => {
    auth.login('demo@supbuddy.tn', 'demo1234').subscribe();
    http.expectOne('/api/auth/login').flush(session);

    TestBed.inject(HttpClient).get('/api/progress/stats').subscribe();
    const req = http.expectOne('/api/progress/stats');
    expect(req.request.headers.get('Authorization')).toBe('Bearer jeton-de-test');
    req.flush({});
  });

  it('ferme la session et renvoie à la connexion si le jeton a expiré', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    auth.login('demo@supbuddy.tn', 'demo1234').subscribe();
    http.expectOne('/api/auth/login').flush(session);

    TestBed.inject(HttpClient).get('/api/chats').subscribe({ error: () => {} });
    http.expectOne('/api/chats').flush({ message: 'Jeton invalide ou expiré' }, { status: 401, statusText: 'Unauthorized' });

    expect(auth.isLoggedIn()).toBe(false);
    expect(localStorage.getItem('supbuddy.session')).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });
});
