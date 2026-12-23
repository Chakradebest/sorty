import { useEffect, useRef } from 'react';
import { iconUrl } from '@/themes/icons';
import { useIcon } from '@/themes/use-icon';
import { cheer } from './effects';

const QUARTERS = 4;

/** The chosen app icon, hopping along the progress line with every decision. */
export function Companion({ value, max }: { value: number; max: number }) {
  const icon = useIcon();
  const body = useRef<HTMLImageElement>(null);
  const last = useRef(value);
  const share = max > 0 ? Math.min(value / max, 1) : 0;

  useEffect(() => {
    const before = last.current;
    last.current = value;
    if (value === before || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const lean = value > before ? 14 : -14;
    body.current?.animate(
      [
        { transform: 'translateY(0) scale(1.12, 0.86)' },
        { transform: `translateY(-14px) rotate(${lean}deg) scale(0.95, 1.08)`, offset: 0.45 },
        { transform: 'translateY(0) scale(1.14, 0.84)', offset: 0.82 },
        { transform: 'none' },
      ],
      { duration: 420, easing: 'cubic-bezier(.3,.6,.4,1)' },
    );
    const quarter = (count: number) => Math.floor((count / max) * QUARTERS);
    // Too small a folder would be nothing but cheering.
    if (max >= 12 && value > before && value < max && quarter(value) > quarter(before)) {
      cheer(body.current);
    }
  }, [value, max]);

  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-6 -top-2.5 transition-transform duration-standard ease-out motion-reduce:transition-none"
      style={{ transform: `translateX(${share * 100}%)` }}
    >
      <img ref={body} src={iconUrl(icon)} alt="" className="-ml-3 size-6" />
    </div>
  );
}
