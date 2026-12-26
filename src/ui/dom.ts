type Child = Node | string | null;

interface Options {
  readonly class?: string;
  readonly attributes?: Readonly<Record<string, string>>;
  readonly onClick?: () => void;
}

/** Creates an element with its class, attributes and children. */
export function create<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  options: Options = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (options.class) element.className = options.class;
  for (const [name, value] of Object.entries(options.attributes ?? {})) {
    element.setAttribute(name, value);
  }
  const { onClick } = options;
  if (onClick) {
    element.addEventListener('click', () => {
      onClick();
    });
  }
  element.append(...children.filter((child) => child !== null));
  return element;
}

/** Turns our own SVG source into an element that screen readers skip. */
export function createSvg(source: string, className: string): SVGElement {
  const template = document.createElement('template');
  template.innerHTML = source;
  const svg = template.content.firstElementChild;
  if (!(svg instanceof SVGElement)) throw new Error('This is not an SVG');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', className);
  return svg;
}

export function createButton(
  className: string,
  onClick: () => void,
  ...children: Child[]
): HTMLButtonElement {
  return create(
    'button',
    { class: className, attributes: { type: 'button' }, onClick },
    ...children,
  );
}

/** Text that only screen readers get. */
export function createHidden(content: string): HTMLSpanElement {
  return create('span', { class: 'visually-hidden' }, content);
}

/** Writes text only when it changed, so that the browser has nothing to lay out again. */
export function setText(element: Element, content: string): void {
  if (element.textContent !== content) element.textContent = content;
}
