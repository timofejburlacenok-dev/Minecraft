import React, { useState } from 'react';
import { X, Hammer } from 'lucide-react';
import { BLOCKS, BlockId, CRAFT_RECIPES, PLACEABLE_BLOCKS } from '../game/blocks';
import { HudSnapshot } from '../game/MinecraftEngine';
import { BlockIcon } from './BlockIcon';

interface InventoryModalProps {
  hud: HudSnapshot;
  atlasCanvas?: HTMLCanvasElement;
  getItemCount: (id: BlockId) => number;
  onCraft: (recipeId: string) => void;
  onAssignHotbar: (slotIdx: number, blockId: BlockId, count: number) => void;
  onSelectSlot: (idx: number) => void;
  onClose: () => void;
}

export const InventoryModal: React.FC<InventoryModalProps> = ({
  hud,
  atlasCanvas,
  getItemCount,
  onCraft,
  onAssignHotbar,
  onSelectSlot,
  onClose,
}) => {
  const [pickedBlock, setPickedBlock] = useState<{ blockId: BlockId; count: number } | null>(null);

  const handleHotbarClick = (slotIdx: number) => {
    if (pickedBlock) {
      onAssignHotbar(slotIdx, pickedBlock.blockId, pickedBlock.count);
      setPickedBlock(null);
    } else {
      onSelectSlot(slotIdx);
    }
  };

  // In survival, show items player currently owns; in creative, show all placeable blocks
  const ownedMap = new Map<BlockId, number>();
  if (hud.mode === 'survival') {
    for (const s of [...hud.hotbar, ...hud.bag]) {
      if (s.blockId !== BlockId.Air && s.count > 0) {
        ownedMap.set(s.blockId, (ownedMap.get(s.blockId) ?? 0) + s.count);
      }
    }
  }

  const catalogBlocks =
    hud.mode === 'creative'
      ? PLACEABLE_BLOCKS
      : PLACEABLE_BLOCKS.filter((id) => (ownedMap.get(id) ?? 0) > 0);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/65 pointer-events-auto">
      <div className="voxel-panel w-full max-w-3xl p-5 sm:p-6 text-stone-100 flex flex-col gap-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <div>
            <h2 className="text-lg font-bold text-stone-100">
              {hud.mode === 'creative' ? 'Каталог блоков и крафт' : 'Инвентарь и верстак'}
            </h2>
            <p className="text-xs text-stone-400">
              {pickedBlock
                ? `Выбрано: ${BLOCKS[pickedBlock.blockId]?.name} — нажмите на ячейку панели 1–9`
                : 'Нажмите на любой блок ниже, чтобы поместить его на панель быстрого доступа'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="voxel-btn bg-zinc-800 hover:bg-zinc-700 p-2 cursor-pointer"
            aria-label="Закрыть инвентарь"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Left: Block Catalog / Owned Resources */}
          <div className="flex flex-col gap-2.5">
            <h3 className="text-xs font-semibold text-stone-300 tracking-wide">
              {hud.mode === 'creative' ? 'Все строительные блоки' : 'Добытые блоки'}
            </h3>
            <div className="grid grid-cols-5 sm:grid-cols-6 gap-2">
              {catalogBlocks.map((blockId) => {
                const count = hud.mode === 'creative' ? 64 : ownedMap.get(blockId) ?? 0;
                const isPicked = pickedBlock?.blockId === blockId;
                return (
                  <button
                    key={blockId}
                    type="button"
                    title={BLOCKS[blockId].name}
                    onClick={() => setPickedBlock({ blockId, count })}
                    className={`relative h-12 flex items-center justify-center cursor-pointer ${
                      isPicked ? 'voxel-slot-active' : 'voxel-slot hover:brightness-110'
                    }`}
                  >
                    <BlockIcon blockId={blockId} atlasCanvas={atlasCanvas} size={32} />
                    {hud.mode === 'survival' && (
                      <span className="absolute bottom-0.5 right-1 text-[10px] font-mono-tabular font-bold text-white">
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
              {catalogBlocks.length === 0 && (
                <p className="col-span-6 text-xs text-stone-400 py-4">
                  Пока нет блоков. Добывайте ресурсы в мире левой кнопкой мыши.
                </p>
              )}
            </div>
          </div>

          {/* Right: Crafting Recipes */}
          <div className="flex flex-col gap-2.5">
            <h3 className="text-xs font-semibold text-stone-300 tracking-wide flex items-center gap-1.5">
              <Hammer className="w-3.5 h-3.5 text-amber-400" />
              Крафт предметов
            </h3>
            <div className="flex flex-col gap-2">
              {CRAFT_RECIPES.map((recipe) => {
                const canCraft =
                  hud.mode === 'creative' ||
                  recipe.ingredients.every((ing) => getItemCount(ing.blockId) >= ing.count);

                return (
                  <div
                    key={recipe.id}
                    className="flex items-center justify-between gap-3 p-2 bg-zinc-900/90 border border-zinc-800"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <BlockIcon blockId={recipe.result.blockId} atlasCanvas={atlasCanvas} size={30} />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-stone-100 truncate">
                          {BLOCKS[recipe.result.blockId].name} ×{recipe.result.count}
                        </div>
                        <div className="text-[11px] text-stone-400 truncate">
                          {recipe.description}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!canCraft}
                      onClick={() => onCraft(recipe.id)}
                      className={`voxel-btn px-3 py-1.5 text-xs font-semibold shrink-0 cursor-pointer ${
                        canCraft
                          ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                          : 'bg-zinc-800 text-stone-500 opacity-60 cursor-not-allowed'
                      }`}
                    >
                      Создать
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Bottom: Hotbar Assignment Row */}
        <div className="border-t border-zinc-800 pt-3 flex flex-col gap-2">
          <div className="text-xs text-stone-300 font-medium">
            Панель быстрого доступа (слоты 1–9)
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {hud.hotbar.map((slot, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleHotbarClick(idx)}
                className={`relative w-12 h-12 flex items-center justify-center cursor-pointer ${
                  idx === hud.selectedSlot ? 'voxel-slot-active' : 'voxel-slot'
                }`}
              >
                <span className="absolute top-0.5 left-1 text-[9px] font-mono-tabular text-stone-400">
                  {idx + 1}
                </span>
                {slot.blockId !== BlockId.Air && slot.count > 0 && (
                  <>
                    <BlockIcon blockId={slot.blockId} atlasCanvas={atlasCanvas} size={32} />
                    {hud.mode === 'survival' && (
                      <span className="absolute bottom-0.5 right-1 text-[10px] font-mono-tabular font-bold text-white">
                        {slot.count}
                      </span>
                    )}
                  </>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
