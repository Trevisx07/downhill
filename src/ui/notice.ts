import { create, createButton } from './dom';
import { type Failure, failureText, text } from './text';
import './notice.css';

/** Says why there is no 3D view, with a button that reloads the page. */
export function createNotice(failure: Failure): HTMLDialogElement {
  const { heading, sentence } = failureText[failure];
  const reload = createButton(
    'sign-button',
    () => {
      location.reload();
    },
    text.reload,
  );
  reload.autofocus = true;
  const notice = create(
    'dialog',
    { class: 'notice', attributes: { 'aria-labelledby': 'notice-heading' } },
    create('h2', { attributes: { id: 'notice-heading' } }, heading),
    create('p', {}, sentence),
    reload,
  );
  // There is nothing to go back to. Browsers let a second Escape close any dialog, so it reopens.
  notice.addEventListener('cancel', (event) => {
    event.preventDefault();
  });
  notice.addEventListener('close', () => {
    notice.showModal();
  });
  return notice;
}
