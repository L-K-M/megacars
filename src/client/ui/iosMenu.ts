import type { Nav } from '../input/nav.ts';
import type { TextBridge } from '../input/textBridge.ts';
import type { Menu } from './menu.ts';

type Rect = { x: number; y: number; w: number; h: number };

/** Mirror the canvas hit areas for VoiceOver without intercepting ordinary touches. */
export class IOSMenu {
  private readonly layer = document.createElement('div');
  private readonly buttons: HTMLButtonElement[] = [];
  private menu: Menu | null = null;

  private readonly nav: Nav;
  private readonly text: TextBridge;

  constructor(nav: Nav, text: TextBridge) {
    this.nav = nav;
    this.text = text;
    this.layer.className = 'game-viewport';
    this.layer.style.pointerEvents = 'none';
    document.body.appendChild(this.layer);
  }

  clear(): void {
    this.layer.replaceChildren();
    this.buttons.length = 0;
    this.menu = null;
  }

  update(menu: Menu | null, width: number, height: number, back: Rect | null, sound: Rect | null, muted: boolean): void {
    if (menu !== this.menu) {
      this.clear();
      this.menu = menu;
    }
    let count = 0;
    const add = (label: string, rect: Rect, disabled = false, index?: number) => {
      let button = this.buttons[count++];
      if (!button) {
        button = document.createElement('button');
        button.tabIndex = -1;
        button.style.cssText = 'position:absolute;appearance:none;background:none;border:none;padding:0;pointer-events:none';
        this.buttons.push(button);
        this.layer.appendChild(button);
      }
      const { x, y, w, h } = rect;
      // Keep elements stable for focus and skip DOM writes on ordinary frames.
      const bounds = [x, y, w, h, width, height, index].join(',');
      if (button.ariaLabel === label && button.disabled === disabled && button.dataset.bounds === bounds) return;
      button.dataset.bounds = bounds;
      button.ariaLabel = label;
      button.disabled = disabled;
      button.style.left = x / width * 100 + '%';
      button.style.top = y / height * 100 + '%';
      button.style.width = w / width * 100 + '%';
      button.style.height = h / height * 100 + '%';
      button.onclick = () => {
        const field = index !== undefined ? menu?.items[index]?.text : undefined;
        if (field) this.text.edit(field, label);
        this.nav.tap(x + w / 2, y + h / 2);
      };
    };
    if (back) add('Back', back);
    for (const r of menu?.hitRects ?? []) {
      const item = menu?.items[r.item];
      if (item) add(item.label(), r, item.disabled?.(), r.item);
      else if (r.item < 0) add(r.item === -1 ? 'Previous page' : 'Next page', r);
    }
    if (sound) add(muted ? 'Turn sound on' : 'Mute sound', sound);
    while (this.buttons.length > count) this.buttons.pop()?.remove();
  }
}
