/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { BlockId, CRAFT_RECIPES, DEFAULT_HOTBAR } from './game/blocks';
import { soundEngine } from './game/audio';
import {
  GameMode,
  GameScreen,
  HudSnapshot,
  MinecraftEngine,
} from './game/MinecraftEngine';
import { TitleScreen } from './components/TitleScreen';
import { HudOverlay } from './components/HudOverlay';
import { InventoryModal } from './components/InventoryModal';
import { PauseModal } from './components/PauseModal';

const INITIAL_HUD: HudSnapshot = {
  health: 20,
  maxHealth: 20,
  oxygen: 10,
  maxOxygen: 10,
  mode: 'survival',
  flying: false,
  isSubmerged: false,
  pointerLocked: false,
  dayNumber: 1,
  timeLabel: 'День',
  dayProgress: 0.22,
  selectedSlot: 0,
  hotbar: DEFAULT_HOTBAR.map((s) => ({ ...s })),
  bag: [],
  targetBlockName: null,
  breakProgress: 0,
  blocksMined: 0,
  blocksPlaced: 0,
  coords: { x: 0, y: 24, z: 0 },
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MinecraftEngine | null>(null);

  const [screen, setScreen] = useState<GameScreen>('title');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new MinecraftEngine(
      container,
      133742,
      (snapshot) => setHud(snapshot),
      (nextScreen) => setScreen(nextScreen),
    );
    engineRef.current = engine;

    const onKeyMute = (e: KeyboardEvent) => {
      if (e.code === 'KeyM') {
        setMuted((prev) => {
          const next = !prev;
          soundEngine.setMuted(next);
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyMute);

    return () => {
      window.removeEventListener('keydown', onKeyMute);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      return next;
    });
  }, []);

  const handleStartGame = useCallback(() => {
    soundEngine.playClick();
    setScreen('playing');
    engineRef.current?.setScreen('playing');
  }, []);

  const handleModeChange = useCallback((mode: GameMode) => {
    soundEngine.playClick();
    engineRef.current?.setMode(mode);
  }, []);

  const handleSelectSlot = useCallback((idx: number) => {
    engineRef.current?.selectSlot(idx);
  }, []);

  const handleOpenPause = useCallback(() => {
    soundEngine.playClick();
    setScreen('paused');
    engineRef.current?.setScreen('paused');
  }, []);

  const handleOpenInventory = useCallback(() => {
    soundEngine.playClick();
    setScreen('inventory');
    engineRef.current?.setScreen('inventory');
  }, []);

  const handleResume = useCallback(() => {
    soundEngine.playClick();
    setScreen('playing');
    engineRef.current?.setScreen('playing');
  }, []);

  const handleRespawn = useCallback(() => {
    soundEngine.playClick();
    setScreen('playing');
    engineRef.current?.respawnPlayer();
  }, []);

  const handleCraft = useCallback((recipeId: string) => {
    const engine = engineRef.current;
    if (!engine) return;
    const recipe = CRAFT_RECIPES.find((r) => r.id === recipeId);
    if (!recipe) return;

    if (hud.mode === 'survival') {
      const hasAll = recipe.ingredients.every(
        (ing) => engine.getItemCount(ing.blockId) >= ing.count,
      );
      if (!hasAll) return;
      for (const ing of recipe.ingredients) {
        engine.consumeItem(ing.blockId, ing.count);
      }
    }
    engine.addItem(recipe.result.blockId, recipe.result.count);
    soundEngine.playCraft();
    // Refresh snapshot via selectSlot on current slot
    engine.selectSlot(hud.selectedSlot);
  }, [hud.mode, hud.selectedSlot]);

  const handleAssignHotbar = useCallback((slotIdx: number, blockId: BlockId, count: number) => {
    engineRef.current?.assignHotbarBlock(slotIdx, blockId, count);
  }, []);

  const handleTimePreset = useCallback((preset: 'morning' | 'noon' | 'sunset' | 'night') => {
    soundEngine.playClick();
    engineRef.current?.setTimePreset(preset);
  }, []);

  const handleNewWorld = useCallback(() => {
    soundEngine.playClick();
    const nextSeed = Math.floor(Math.random() * 900000) + 100000;
    engineRef.current?.regenerateWorld(nextSeed);
    setScreen('playing');
    engineRef.current?.setScreen('playing');
  }, []);

  const handleBackToTitle = useCallback(() => {
    soundEngine.playClick();
    setScreen('title');
    engineRef.current?.setScreen('title');
  }, []);

  const getItemCount = useCallback((blockId: BlockId) => {
    return engineRef.current?.getItemCount(blockId) ?? 0;
  }, []);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0b1218]">
      {/* Isolated WebGL Canvas Mount Container */}
      <div ref={mountRef} className="fixed inset-0 w-full h-full" />

      {screen === 'title' && (
        <TitleScreen
          mode={hud.mode}
          onModeChange={handleModeChange}
          onStart={handleStartGame}
        />
      )}

      {screen === 'playing' && (
        <HudOverlay
          hud={hud}
          atlasCanvas={engineRef.current?.getAtlasCanvas()}
          muted={muted}
          onToggleMute={handleToggleMute}
          onOpenPause={handleOpenPause}
          onOpenInventory={handleOpenInventory}
          onSelectSlot={handleSelectSlot}
        />
      )}

      {screen === 'inventory' && (
        <InventoryModal
          hud={hud}
          atlasCanvas={engineRef.current?.getAtlasCanvas()}
          getItemCount={getItemCount}
          onCraft={handleCraft}
          onAssignHotbar={handleAssignHotbar}
          onSelectSlot={handleSelectSlot}
          onClose={handleResume}
        />
      )}

      {(screen === 'paused' || screen === 'gameover') && (
        <PauseModal
          screen={screen}
          hud={hud}
          muted={muted}
          onResume={handleResume}
          onRespawn={handleRespawn}
          onToggleMode={handleModeChange}
          onTimePreset={handleTimePreset}
          onNewWorld={handleNewWorld}
          onToggleMute={handleToggleMute}
          onBackToTitle={handleBackToTitle}
        />
      )}
    </div>
  );
}
