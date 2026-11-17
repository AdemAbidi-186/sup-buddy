import { TestBed } from '@angular/core/testing';
import { SoundEngine } from './sound-engine';
import { FakeAudioContext } from './testing/fake-audio-context';
import { UiSoundService } from './ui-sound';

describe('UiSoundService', () => {
  let sound: UiSoundService;

  beforeEach(async () => {
    localStorage.clear();
    document.body.innerHTML = '';
    vi.stubGlobal('AudioContext', FakeAudioContext);
    sound = TestBed.inject(UiSoundService);
    sound.listen();
    await TestBed.inject(SoundEngine).unlock();
  });

  afterEach(() => vi.unstubAllGlobals());

  const click = (html: string) => {
    document.body.innerHTML = html;
    document.body.querySelector<HTMLElement>('[data-test]')!.click();
  };

  it("reste muet sur les pages publiques", () => {
    sound.play('success');
    expect(sound.beat()).toBe(0);
  });

  it("joue un son dans l'espace connecté", () => {
    sound.active.set(true);
    sound.play('success');
    expect(sound.beat()).toBe(1);
  });

  it('fait taper chaque bouton', () => {
    sound.active.set(true);
    click('<button data-test>Valider</button>');
    expect(sound.beat()).toBe(1);
  });

  it('se tait sur un bouton marqué data-sound="none"', () => {
    sound.active.set(true);
    click('<button data-test data-sound="none">Valider ma réponse</button>');
    expect(sound.beat()).toBe(0);
  });

  it('ignore les boutons désactivés', () => {
    sound.active.set(true);
    document.body.innerHTML = '<button data-test disabled>Valider</button>';
    document.body.querySelector('button')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(sound.beat()).toBe(0);
  });

  it("joue l'arrêt puis coupe et enregistre le choix", () => {
    sound.active.set(true);
    sound.toggle();
    expect(sound.beat()).toBe(1);
    expect(sound.enabled()).toBe(false);
    expect(localStorage.getItem('supbuddy.sound')).toBe('off');

    sound.play('tap');
    expect(sound.beat()).toBe(1);
  });
});
