import React from 'react';
import { Play, RotateCcw, Sun, Sunset, Moon, Sunrise } from 'lucide-react';
import { GameMode, GameScreen, HudSnapshot } from '../game/MinecraftEngine';

interface PauseModalProps {
  screen: GameScreen;
  hud: HudSnapshot;
  muted: boolean;
  onResume: () => void;
  onRespawn: () => void;
  onToggleMode: (mode: GameMode) => void;
  onTimePreset: (preset: 'morning' | 'noon' | 'sunset' | 'night') => void;
  onNewWorld: () => void;
  onToggleMute: () => void;
  onBackToTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  screen,
  hud,
  muted,
  onResume,
  onRespawn,
  onToggleMode,
  onTimePreset,
  onNewWorld,
  onToggleMute,
  onBackToTitle,
}) => {
  const isGameOver = screen === 'gameover';

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/70 pointer-events-auto">
      <div className="voxel-panel w-full max-w-md p-6 text-stone-100 flex flex-col gap-5">
        <div className="text-center border-b border-zinc-800 pb-3">
          <h2 className="text-xl font-bold tracking-wide text-stone-100">
            {isGameOver ? 'Вы погибли!' : 'Меню паузы'}
          </h2>
          <p className="text-xs text-stone-400 mt-1 font-mono-tabular">
            Добыто блоков: {hud.blocksMined} · Поставлено: {hud.blocksPlaced}
          </p>
        </div>

        {isGameOver ? (
          <div className="flex flex-col gap-3">
            <button
              type="button"
              onClick={onRespawn}
              className="voxel-btn w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm cursor-pointer"
            >
              Возродиться
            </button>
            <button
              type="button"
              onClick={onBackToTitle}
              className="voxel-btn w-full py-2.5 bg-zinc-800 hover:bg-zinc-700 text-stone-200 font-medium text-sm cursor-pointer"
            >
              На главный экран
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <button
              type="button"
              onClick={onResume}
              className="voxel-btn w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              Продолжить игру
            </button>

            {/* Game Mode Switch */}
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-stone-400">Режим игры</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onToggleMode('survival')}
                  className={`voxel-btn py-2 text-xs font-semibold cursor-pointer ${
                    hud.mode === 'survival'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-zinc-800 text-stone-300'
                  }`}
                >
                  Выживание
                </button>
                <button
                  type="button"
                  onClick={() => onToggleMode('creative')}
                  className={`voxel-btn py-2 text-xs font-semibold cursor-pointer ${
                    hud.mode === 'creative'
                      ? 'bg-amber-600 text-white'
                      : 'bg-zinc-800 text-stone-300'
                  }`}
                >
                  Творчество (Полёт: F)
                </button>
              </div>
            </div>

            {/* Time of Day Presets */}
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-stone-400">Время суток</span>
              <div className="grid grid-cols-4 gap-1.5">
                <button
                  type="button"
                  onClick={() => onTimePreset('morning')}
                  className="voxel-btn bg-zinc-800 hover:bg-zinc-700 py-2 text-xs flex flex-col items-center gap-1 cursor-pointer"
                >
                  <Sunrise className="w-3.5 h-3.5 text-amber-300" />
                  Утро
                </button>
                <button
                  type="button"
                  onClick={() => onTimePreset('noon')}
                  className="voxel-btn bg-zinc-800 hover:bg-zinc-700 py-2 text-xs flex flex-col items-center gap-1 cursor-pointer"
                >
                  <Sun className="w-3.5 h-3.5 text-yellow-300" />
                  День
                </button>
                <button
                  type="button"
                  onClick={() => onTimePreset('sunset')}
                  className="voxel-btn bg-zinc-800 hover:bg-zinc-700 py-2 text-xs flex flex-col items-center gap-1 cursor-pointer"
                >
                  <Sunset className="w-3.5 h-3.5 text-orange-400" />
                  Закат
                </button>
                <button
                  type="button"
                  onClick={() => onTimePreset('night')}
                  className="voxel-btn bg-zinc-800 hover:bg-zinc-700 py-2 text-xs flex flex-col items-center gap-1 cursor-pointer"
                >
                  <Moon className="w-3.5 h-3.5 text-sky-300" />
                  Ночь
                </button>
              </div>
            </div>

            {/* Audio + World Reset */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onToggleMute}
                className="voxel-btn bg-zinc-800 hover:bg-zinc-700 py-2.5 text-xs font-medium cursor-pointer"
              >
                {muted ? 'Звук: Выкл' : 'Звук: Вкл'}
              </button>
              <button
                type="button"
                onClick={onNewWorld}
                className="voxel-btn bg-zinc-800 hover:bg-zinc-700 py-2.5 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Новый мир
              </button>
            </div>

            <button
              type="button"
              onClick={onBackToTitle}
              className="voxel-btn bg-zinc-900 hover:bg-zinc-800 py-2 text-xs text-stone-300 cursor-pointer"
            >
              Выйти в главное меню
            </button>

            <div className="text-[11px] text-stone-400 border-t border-zinc-800 pt-2.5 leading-relaxed">
              WASD — ходьба · Shift — бег · Пробел — прыжок (двойной в Творчестве — полёт) · ЛКМ — копать · ПКМ / R — ставить блок · E — инвентарь и крафт
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
