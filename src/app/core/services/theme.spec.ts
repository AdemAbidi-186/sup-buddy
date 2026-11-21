import { TestBed } from '@angular/core/testing';
import { ThemeService } from './theme';

describe('ThemeService', () => {
  let osDark = false;

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    vi.stubGlobal('matchMedia', () => ({
      matches: osDark,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
  });

  afterEach(() => vi.unstubAllGlobals());

  const create = () => {
    const theme = TestBed.inject(ThemeService);
    TestBed.tick();
    return theme;
  };

  it("suit le réglage de l'OS sans figer de choix", () => {
    osDark = true;
    const theme = create();
    expect(theme.mode()).toBe('system');
    expect(theme.isDark()).toBe(true);
    expect(document.documentElement.dataset['theme']).toBe('dark');
  });

  it('bascule et retient le choix', () => {
    osDark = false;
    const theme = create();
    theme.toggle();
    TestBed.tick();
    expect(theme.isDark()).toBe(true);
    expect(localStorage.getItem('supbuddy.theme')).toBe('dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');
  });

  it('reprend le choix enregistré', () => {
    osDark = true;
    localStorage.setItem('supbuddy.theme', 'light');
    expect(create().isDark()).toBe(false);
  });
});
