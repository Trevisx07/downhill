import type { SaveData } from '../game/save-data';
import { create, createButton } from './dom';
import { createIcon } from './icons';
import { text } from './text';
import type { Send } from './view';

/** A button that says whether the sound is on, and switches it. */
export class SoundSwitch {
  readonly element: HTMLButtonElement;

  constructor(send: Send, save: SaveData) {
    this.element = createButton('plain-button sound-switch', () => {
      send({ type: 'switchSound' });
    });
    this.element.setAttribute('aria-keyshortcuts', 'M');
    this.show(save);
  }

  show({ isSoundOn }: SaveData): void {
    this.element.replaceChildren(
      createIcon(isSoundOn ? 'soundOn' : 'soundOff'),
      create('span', {}, isSoundOn ? text.sound.on : text.sound.off),
      create('kbd', { attributes: { 'aria-hidden': 'true' } }, 'M'),
    );
  }
}
