import type { LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Checkbox } from '@/components/checkbox';
import { GlassBar } from '@/components/glass-bar';

interface GlassBenchProps {
  actions: readonly { icon: LucideIcon; label: string; color?: string }[];
}

/**
 * A glass surface over black, white and saturated bands. The bands can move,
 * which makes the blur redraw every frame: the worst case for the GPU.
 */
export function GlassBench({ actions }: GlassBenchProps) {
  const [moving, setMoving] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!context) return;
    const { width, height } = context.canvas;
    const bands = 12;
    for (let band = 0; band < bands; band++) {
      const kind = band % 3;
      context.fillStyle = kind === 0 ? 'black' : kind === 1 ? 'white' : `hsl(${band * 30} 90% 50%)`;
      context.fillRect((band * width) / bands, 0, width / bands, height);
    }
  }, []);

  return (
    <div className="flex w-full flex-col gap-2">
      <div className="relative h-72 overflow-hidden rounded-card" data-testid="glass-bench">
        <canvas
          ref={canvas}
          width={1440}
          height={288}
          className={`h-full w-[200%] max-w-none ${moving ? 'glass-bench-moving' : ''}`}
        />
        <GlassBar label="Example">
          {actions.map(({ icon: Icon, label, color = '' }) => (
            <span key={label} className="flex h-10 items-center gap-2 px-3">
              <Icon aria-hidden size={20} strokeWidth={1.5} className={color} />
              {label}
            </span>
          ))}
        </GlassBar>
      </div>
      <Checkbox checked={moving} onCheckedChange={setMoving}>
        Move the background
      </Checkbox>
    </div>
  );
}
