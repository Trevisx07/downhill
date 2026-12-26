import type { ShareLinks } from '../game/result';
import { create, createButton, setText } from './dom';
import { createIcon } from './icons';
import { text } from './text';

/** Copies links to this race. When copying is blocked, it shows the link to copy by hand. */
export function createShareBox({ challenge, run }: ShareLinks): HTMLElement {
  const status = create('p', { class: 'help', attributes: { role: 'status' } });
  const field = create('input', {
    class: 'share-link',
    attributes: { type: 'text', readonly: '', 'aria-label': text.share.field },
  });
  field.hidden = true;

  const createCopy = (name: string, hash: string, copied: string) =>
    createButton(
      'plain-button share-button',
      () => {
        const link = createAddress(hash);
        void copy(link).then((isCopied) => {
          setText(status, isCopied ? copied : text.share.blocked);
          field.hidden = isCopied;
          if (isCopied) return;
          field.value = link;
          field.select();
        });
      },
      createIcon('link'),
      name,
    );
  return create(
    'section',
    { class: 'share' },
    create('h2', {}, text.share.heading),
    run ? createCopy(text.share.run, run, text.share.runCopied) : null,
    createCopy(text.share.challenge, challenge, text.share.challengeCopied),
    run ? null : create('p', { class: 'help' }, text.share.tooLong),
    status,
    field,
  );
}

/** The page without options that are only for testing. */
function createAddress(hash: string): string {
  const address = new URL(location.href);
  address.search = '';
  address.hash = hash;
  return address.href;
}

async function copy(link: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(link);
    return true;
  } catch {
    // Browsers only allow this on secure pages, and people can turn it off.
    return false;
  }
}
