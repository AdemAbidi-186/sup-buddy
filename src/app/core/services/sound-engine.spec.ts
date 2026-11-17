import { TestBed } from '@angular/core/testing';
import { SoundEngine } from './sound-engine';
import { FakeAudioContext } from './testing/fake-audio-context';

describe('SoundEngine', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('AudioContext', FakeAudioContext);
  });

  afterEach(() => vi.unstubAllGlobals());

  it('active le son par défaut, sans choix enregistré', () => {
    const engine = TestBed.inject(SoundEngine);
    expect(engine.enabled()).toBe(true);
    expect(engine.chosen()).toBe(false);
    expect(engine.volume()).toBe(0.8);
  });

  it('reprend le choix et le volume enregistrés', () => {
    localStorage.setItem('supbuddy.sound', 'off');
    localStorage.setItem('supbuddy.sound-volume', '0.35');
    const engine = TestBed.inject(SoundEngine);
    expect(engine.enabled()).toBe(false);
    expect(engine.chosen()).toBe(true);
    expect(engine.volume()).toBe(0.35);
  });

  it("respecte l'ancien réglage des sons de l'interface", () => {
    localStorage.setItem('supbuddy.ui-sound', 'off');
    const engine = TestBed.inject(SoundEngine);
    expect(engine.enabled()).toBe(false);
    expect(engine.chosen()).toBe(true);
  });

  it('enregistre le choix et borne le volume', () => {
    const engine = TestBed.inject(SoundEngine);
    engine.setEnabled(false);
    engine.setVolume(1.7);
    expect(localStorage.getItem('supbuddy.sound')).toBe('off');
    expect(engine.chosen()).toBe(true);
    expect(engine.volume()).toBe(1);
    expect(localStorage.getItem('supbuddy.sound-volume')).toBe('1.00');
  });

  it("ne donne l'heure du son qu'une fois le contexte démarré et le son actif", async () => {
    const engine = TestBed.inject(SoundEngine);
    expect(engine.now()).toBeNull();

    await engine.unlock();
    expect(engine.running()).toBe(true);
    expect(engine.now()).toBe(0);

    engine.setEnabled(false);
    expect(engine.now()).toBeNull();
  });

  it('ne crée aucun contexte tant que le son est coupé', async () => {
    localStorage.setItem('supbuddy.sound', 'off');
    const engine = TestBed.inject(SoundEngine);
    await engine.unlock();
    expect(engine.ctx).toBeUndefined();
  });
});
