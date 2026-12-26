import type { Racer, RacerId } from '../game/standings';
import { create, setText } from './dom';
import { createLineSample } from './icons';
import { type RacerNames, describeRacer, text } from './text';

interface Row {
  readonly element: HTMLLIElement;
  readonly rank: HTMLElement;
  readonly status: HTMLElement;
}

/** The live race order. Rows glide to their new place when it changes. */
export class Standings {
  readonly element = create('ul', {
    class: 'standings',
    attributes: { 'aria-label': text.race.standings },
  });
  readonly #rows = new Map<RacerId, Row>();
  readonly #names: RacerNames;

  constructor(names: RacerNames) {
    this.#names = names;
  }

  show(order: readonly Racer[]): void {
    this.element.style.setProperty('--rows', String(order.length));
    order.forEach((racer, place) => {
      const row = this.#rows.get(racer.id) ?? this.#addRow(racer.id);
      setText(row.rank, String(place + 1));
      setText(row.status, describeRacer(racer));
      row.element.style.setProperty('--place', String(place));
      row.element.dataset.status = racer.status;
    });
  }

  #addRow(id: RacerId): Row {
    const rank = create('span', { class: 'rank' });
    const status = create('span', { class: 'racer-status' });
    const element = create(
      'li',
      { attributes: { 'data-racer': id } },
      rank,
      create('span', { class: 'racer-name' }, this.#names[id]),
      createLineSample(id),
      status,
    );
    this.element.append(element);
    const row = { element, rank, status };
    this.#rows.set(id, row);
    return row;
  }
}
