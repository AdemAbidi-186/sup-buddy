import { TestBed } from '@angular/core/testing';
import { ApertureAudioService } from './aperture-audio';
import { SoundEngine } from './sound-engine';
import { FakeAudioContext } from './testing/fake-audio-context';

describe('ApertureAudioService', () => {
  beforeEach(() => {
    localStorage.clear();
    FakeAudioContext.started = 0;
    vi.stubGlobal('AudioContext', FakeAudioContext);
  });

  afterEach(() => vi.unstubAllGlobals());

  it("garde le film muet tant que le visiteur n'a pas choisi", async () => {
    const audio = TestBed.inject(ApertureAudioService);
    await TestBed.inject(SoundEngine).unlock();

    expect(audio.enabled()).toBe(false);
    audio.thud();
    expect(FakeAudioContext.started).toBe(0);
  });

  it('sonne une fois le son activé depuis le film, et retient ce choix', async () => {
    const audio = TestBed.inject(ApertureAudioService);
    await audio.toggle();

    expect(audio.enabled()).toBe(true);
    expect(localStorage.getItem('supbuddy.sound')).toBe('on');
    const before = FakeAudioContext.started;
    audio.thud();
    expect(FakeAudioContext.started).toBeGreaterThan(before);
  });

  it("suit un son coupé depuis l'espace étudiant", async () => {
    localStorage.setItem('supbuddy.sound', 'on');
    const audio = TestBed.inject(ApertureAudioService);
    const engine = TestBed.inject(SoundEngine);
    await engine.unlock();
    expect(audio.enabled()).toBe(true);

    engine.setEnabled(false);
    expect(audio.enabled()).toBe(false);
  });
});
