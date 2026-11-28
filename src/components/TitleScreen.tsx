import React, { useEffect } from 'react';
import { Play, Compass, Hammer } from 'lucide-react';
import { GameMode } from '../game/MinecraftEngine';

interface TitleScreenProps {
  mode: GameMode;
  onModeChange: (mode: GameMode) => void;
  onStart: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({ mode, onModeChange, onStart }) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        onStart();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onStart]);

  return (
    <div className="fixed inset-0 z-20 flex flex-col items-center justify-between px-6 py-10 pointer-events-auto bg-gradient-to-b from-black/55 via-black/20 to-black/75">
      {/* Top quiet spacer & seed/edition note */}
      <div className="w-full max-w-4xl flex items-center justify-center">
        <span className="text-xs font-medium tracking-wider text-stone-200/85">
          Воксельная песочница · Процедурный 3D-мир
        </span>
      </div>

      {/* Center bespoke blocky SVG Title Lockup + Mode + Primary Start CTA */}
      <div className="flex flex-col items-center gap-7 max-w-2xl text-center">
        {/* Custom Inline SVG Minecraft-inspired 3D extruded title lockup */}
        <svg
          viewBox="0 0 680 128"
          className="w-[min(92vw,620px)] h-auto drop-shadow-[0_10px_22px_rgba(0,0,0,0.75)]"
          role="img"
          aria-label="МАЙНКРАФТ"
        >
          <defs>
            <linearGradient id="mcStone" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f5f5f4" />
              <stop offset="48%" stopColor="#d6d3d1" />
              <stop offset="52%" stopColor="#a8a29e" />
              <stop offset="100%" stopColor="#78716c" />
            </linearGradient>
            <linearGradient id="mcGrass" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#84cc16" />
              <stop offset="100%" stopColor="#4d7c0f" />
            </linearGradient>
          </defs>
          {/* Extrusion shadow layer */}
          <text
            x="340"
            y="84"
            textAnchor="middle"
            className="font-pixel"
            fontSize="54"
            letterSpacing="4"
            fill="#1c1917"
            transform="translate(0, 8)"
          >
            МАЙНКРАФТ
          </text>
          {/* Mid bevel layer */}
          <text
            x="340"
            y="84"
            textAnchor="middle"
            className="font-pixel"
            fontSize="54"
            letterSpacing="4"
            fill="#44403c"
            transform="translate(0, 4)"
          >
            МАЙНКРАФТ
          </text>
          {/* Main stone face */}
          <text
            x="340"
            y="84"
            textAnchor="middle"
            className="font-pixel"
            fontSize="54"
            letterSpacing="4"
            fill="url(#mcStone)"
            stroke="#18181b"
            strokeWidth="3"
            paintOrder="stroke"
          >
            МАЙНКРАФТ
          </text>
          {/* Grass accent bar beneath */}
          <rect x="190" y="102" width="300" height="8" fill="url(#mcGrass)" stroke="#18181b" strokeWidth="2" />
          <rect x="190" y="110" width="300" height="6" fill="#7c5536" stroke="#18181b" strokeWidth="2" />
        </svg>

        {/* Mode Selector */}
        <div className="flex items-center gap-2 p-1.5 bg-zinc-950/85 border-2 border-zinc-900">
          <button
            type="button"
            onClick={() => onModeChange('survival')}
            className={`voxel-btn flex items-center gap-2 px-4 py-2 text-sm font-medium cursor-pointer whitespace-nowrap ${
              mode === 'survival'
                ? 'bg-emerald-600 text-white'
                : 'bg-zinc-800 text-stone-300 hover:text-white'
            }`}
          >
            <Compass className="w-4 h-4" />
            Выживание
          </button>
          <button
            type="button"
            onClick={() => onModeChange('creative')}
            className={`voxel-btn flex items-center gap-2 px-4 py-2 text-sm font-medium cursor-pointer whitespace-nowrap ${
              mode === 'creative'
                ? 'bg-amber-600 text-white'
                : 'bg-zinc-800 text-stone-300 hover:text-white'
            }`}
          >
            <Hammer className="w-4 h-4" />
            Творчество
          </button>
        </div>

        {/* Primary CTA */}
        <button
          type="button"
          onClick={onStart}
          className="voxel-btn flex items-center justify-center gap-3 px-10 py-4 bg-emerald-600 hover:bg-emerald-500 text-white text-lg font-bold tracking-wide cursor-pointer min-w-[240px]"
        >
          <Play className="w-5 h-5 fill-current" />
          Играть
        </button>
      </div>

      {/* Single flat control-hint line */}
      <div className="w-full max-w-4xl text-center">
        <p className="text-xs sm:text-sm text-stone-200/90 font-medium tracking-tight">
          WASD Движение · ЛКМ Копать · ПКМ / R Ставить · Пробел Прыжок · 1–9 Слоты · E Инвентарь · Esc Пауза
        </p>
      </div>
    </div>
  );
};
