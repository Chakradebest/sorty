import { bend, MOST_BENT } from '@/components/bend';
import type { ActionKind } from '@/features/review/session';

const isStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const between = (low: number, high: number) => low + Math.random() * (high - low);

/** Small pieces thrown from a point. They remove themselves. */
function scatter(
  x: number,
  y: number,
  colors: readonly string[],
  { count, reach, paper = false }: { count: number; reach: number; paper?: boolean },
): void {
  for (let i = 0; i < count; i++) {
    const piece = document.createElement('span');
    piece.className = paper ? 'piece piece-paper' : 'piece';
    piece.ariaHidden = 'true';
    piece.style.left = `${x}px`;
    piece.style.top = `${y}px`;
    piece.style.color = colors[i % colors.length] ?? 'currentColor';
    document.body.append(piece);
    const angle = between(-Math.PI * 0.95, -Math.PI * 0.05);
    const far = between(reach * 0.4, reach);
    const [dx, dy] = [Math.cos(angle) * far, Math.sin(angle) * far];
    const turn = paper ? between(-540, 540) : 0;
    const flight = piece.animate(
      [
        { transform: 'translate(0, 0) scale(0.4)', opacity: 1, easing: 'cubic-bezier(0,0,.3,1)' },
        {
          transform: `translate(${dx}px, ${dy}px) rotate(${turn / 2}deg)`,
          opacity: 1,
          offset: 0.4,
          easing: 'cubic-bezier(.5,0,1,.6)',
        },
        {
          transform: `translate(${dx * 1.35}px, ${dy + reach * (paper ? 1.8 : 0.7)}px) rotate(${turn}deg) scale(${paper ? 1 : 0.2})`,
          opacity: 0,
        },
      ],
      { duration: paper ? between(1300, 2300) : between(420, 640) },
    );
    flight.finished.then(
      () => piece.remove(),
      () => piece.remove(),
    );
  }
}

/** Where the file being moved goes, if that folder is on screen. */
let pocket: number | null = null;
export function headFor(destination: number | null): void {
  pocket = destination;
}

function buttonFor(action: ActionKind): HTMLElement | null {
  const folder = action === 'move' && pocket !== null && `[data-pocket="${pocket}"]`;
  return (
    (folder && document.querySelector<HTMLElement>(folder)) ||
    document.querySelector<HTMLElement>(`[role="toolbar"] [data-drop="${action}"]`)
  );
}

/** From the middle of the card to the middle of an action's button. */
export function pathTo(action: ActionKind, card: Element | null): { x: number; y: number } | null {
  const button = buttonFor(action);
  if (!button || !card) return null;
  const from = card.getBoundingClientRect();
  const to = button.getBoundingClientRect();
  return {
    x: to.left + to.width / 2 - (from.left + from.width / 2),
    y: to.top + to.height / 2 - (from.top + from.height / 2),
  };
}

const colorOf: Partial<Record<ActionKind, string>> = {
  keep: 'var(--keep)',
  later: 'var(--later)',
  trash: 'var(--trash)',
  move: 'var(--accent)',
};

/** Time for a file to reach its button, in milliseconds. */
export const FLIGHT = 420;

/** The button swallows the file: it bulges, the glass wobbles, and a few drops fly. */
export function swallow(action: ActionKind): void {
  if (isStill()) return;
  setTimeout(() => {
    const button = buttonFor(action);
    if (!button) return;
    const box = button.getBoundingClientRect();
    bend(button.closest('[data-material]'), MOST_BENT, 1, { stiffness: 300, damping: 9 });
    button.animate(
      [
        { transform: 'scale(1)' },
        { transform: 'scale(1.22, 0.86)', offset: 0.25 },
        { transform: 'scale(0.94, 1.1)', offset: 0.55 },
        { transform: 'scale(1)' },
      ],
      { duration: 380, easing: 'ease-out' },
    );
    const color = colorOf[action];
    if (color) scatter(box.left + box.width / 2, box.top, [color], { count: 7, reach: 54 });
  }, FLIGHT * 0.8);
}

/** For a quarter, half and three quarters of a folder. */
export function cheer(at: Element | null): void {
  if (!at || isStill()) return;
  const box = at.getBoundingClientRect();
  scatter(box.left + box.width / 2, box.top + box.height / 2, celebration, {
    count: 14,
    reach: 70,
  });
}

const celebration = ['var(--accent)', 'var(--keep)', 'var(--later)', 'var(--trash)'];

/** A folder is done: little files rain from both sides. */
export function celebrate(area: Element | null): void {
  if (!area || isStill()) return;
  const box = area.getBoundingClientRect();
  for (const share of [0.2, 0.5, 0.8]) {
    scatter(box.left + box.width * share, box.top + box.height * 0.55, celebration, {
      count: 22,
      reach: Math.min(box.height * 0.55, 380),
      paper: true,
    });
  }
}
