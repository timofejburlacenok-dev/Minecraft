import React from 'react';
import { Volume2, VolumeX, Pause, Backpack } from 'lucide-react';
import { BLOCKS, BlockId } from '../game/blocks';
import { HudSnapshot } from '../game/MinecraftEngine';
import { BlockIcon } from './BlockIcon';

interface HudOverlayProps {
  hud: HudSnapshot;
  atlasCanvas?: HTMLCanvasElement;
  muted: boolean;
  onToggleMute: () => void;
  onOpenPause: () => void;
  onOpenInventory: () => void;
  onSelectSlot: (idx: number) => void;
}

export const HudOverlay: React.FC<HudOverlayProps> = ({
  hud,
  atlasCanvas,
  muted,
  onToggleMute,
  onOpenPause,
  onOpenInventory,
  onSelectSlot,
}) => {
  const activeSlot = hud.hotbar[hud.selectedSlot];
  const activeBlockName =
    activeSlot && activeSlot.blockId !== BlockId.Air ? BLOCKS[activeSlot.blockId]?.name : null;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 sm:p-4">
      {/* Underwater subtle blue tint */}
      {hud.isSubmerged && (
        <div className="fixed inset-0 bg-sky-900/35 pointer-events-none" />
      )}

      {/* Top Row: Clean unboxed metadata left + compact utility buttons right */}
      <div className="relative z-10 flex items-start justify-between gap-4">
        <div className="bg-zinc-950/75 border border-zinc-800 px-3 py-1.5 text-xs text-stone-200 flex items-center gap-2 font-mono-tabular">
          <span className="font-semibold text-stone-100">День {hud.dayNumber}</span>
          <span className="text-stone-500">·</span>
          <span>{hud.timeLabel}</span>
          <span className="text-stone-500">·</span>
          <span>{hud.mode === 'survival' ? 'Выживание' : hud.flying ? 'Полёт' : 'Творчество'}</span>
          <span className="hidden sm:inline text-stone-500">·</span>
          <span className="hidden sm:inline text-stone-400">
            {hud.coords.x}, {hud.coords.y}, {hud.coords.z}
          </span>
        </div>

        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={onOpenInventory}
            title="Инвентарь и крафт (E)"
            className="voxel-btn bg-zinc-900/90 hover:bg-zinc-800 text-stone-200 px-2.5 py-2 flex items-center gap-1.5 text-xs font-medium cursor-pointer"
          >
            <Backpack className="w-4 h-4" />
            <span className="hidden sm:inline">Инвентарь (E)</span>
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            title={muted ? 'Включить звук' : 'Выключить звук'}
            className="voxel-btn bg-zinc-900/90 hover:bg-zinc-800 text-stone-200 p-2 cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onOpenPause}
            title="Пауза (Esc)"
            className="voxel-btn bg-zinc-900/90 hover:bg-zinc-800 text-stone-200 p-2 cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Center Crosshair & Look Hint */}
      <div className="fixed inset-0 flex items-center justify-center pointer-events-none">
        <div className="relative flex items-center justify-center">
          {/* Crisp pixel crosshair */}
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
            <rect x="9" y="3" width="2" height="14" fill="rgba(255,255,255,0.9)" stroke="rgba(0,0,0,0.65)" strokeWidth="0.6" />
            <rect x="3" y="9" width="14" height="2" fill="rgba(255,255,255,0.9)" stroke="rgba(0,0,0,0.65)" strokeWidth="0.6" />
          </svg>

          {/* Mining progress bar */}
          {hud.breakProgress > 0 && (
            <div className="absolute top-7 w-16 h-1.5 bg-zinc-950/90 border border-zinc-800">
              <div
                className="h-full bg-amber-400"
                style={{ width: `${Math.round(hud.breakProgress * 100)}%` }}
              />
            </div>
          )}

          {/* Target block tooltip */}
          {hud.targetBlockName && (
            <div className="absolute -top-7 whitespace-nowrap bg-zinc-950/75 px-2 py-0.5 text-[11px] font-medium text-stone-200 border border-zinc-800">
              {hud.targetBlockName}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Cluster: Health/Oxygen + Active Block Name + 9-Slot Hotbar */}
      <div className="relative z-10 flex flex-col items-center gap-1.5">
        {!hud.pointerLocked && (
          <div className="text-[11px] text-stone-200/90 bg-zinc-950/75 border border-zinc-800 px-2.5 py-0.5 mb-0.5">
            Нажмите на экран для захвата мыши или зажмите ЛКМ и ведите для обзора
          </div>
        )}

        {activeBlockName && (
          <div className="text-xs font-medium text-stone-100 bg-zinc-950/70 px-2 py-0.5 border border-zinc-800">
            {activeBlockName}
          </div>
        )}

        {/* Survival Hearts & Underwater Oxygen */}
        {hud.mode === 'survival' && (
          <div className="w-full max-w-[440px] flex items-center justify-between px-1">
            <div className="flex items-center gap-0.5" aria-label={`Здоровье ${hud.health} из ${hud.maxHealth}`}>
              {Array.from({ length: 10 }).map((_, i) => {
                const hpForHeart = hud.health - i * 2;
                const full = hpForHeart >= 2;
                const half = hpForHeart === 1;
                return (
                  <svg key={i} width="14" height="14" viewBox="0 0 9 9" className="pixelated">
                    <path
                      d="M1 1h2v1h1v1h1V2h1V1h2v3H7v2H5v2H4V6H2V4H1V1z"
                      fill="#18181b"
                    />
                    {full && (
                      <path d="M2 2h1v1h1v1h1V3h1V2h1v2H6v2H5v1H4V6H3V4H2V2z" fill="#ef4444" />
                    )}
                    {half && (
                      <path d="M2 2h1v1h1v1h0.5v3H4V6H3V4H2V2z" fill="#ef4444" />
                    )}
                  </svg>
                );
              })}
            </div>

            {hud.isSubmerged && (
              <div className="flex items-center gap-0.5" aria-label={`Кислород ${hud.oxygen} из ${hud.maxOxygen}`}>
                {Array.from({ length: 10 }).map((_, i) => (
                  <svg key={i} width="12" height="12" viewBox="0 0 8 8" className="pixelated">
                    <rect
                      x="1"
                      y="1"
                      width="6"
                      height="6"
                      fill={i < hud.oxygen ? '#38bdf8' : 'rgba(24,24,27,0.7)'}
                      stroke="#0c4a6e"
                      strokeWidth="1"
                    />
                  </svg>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 9-Slot Voxel Hotbar */}
        <div className="flex items-center gap-1 p-1.5 bg-zinc-950/90 border-2 border-zinc-900 pointer-events-auto">
          {hud.hotbar.map((slot, idx) => {
            const isSelected = idx === hud.selectedSlot;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => onSelectSlot(idx)}
                className={`relative w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center cursor-pointer ${
                  isSelected ? 'voxel-slot-active' : 'voxel-slot'
                }`}
              >
                <span className="absolute top-0.5 left-1 text-[9px] font-mono-tabular text-stone-400">
                  {idx + 1}
                </span>
                {slot.blockId !== BlockId.Air && slot.count > 0 && (
                  <>
                    <BlockIcon blockId={slot.blockId} atlasCanvas={atlasCanvas} size={32} />
                    {hud.mode === 'survival' && (
                      <span className="absolute bottom-0.5 right-1 text-[10px] font-mono-tabular font-bold text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)]">
                        {slot.count}
                      </span>
                    )}
                  </>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
