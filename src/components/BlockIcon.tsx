import React from 'react';
import { BLOCKS, BlockId } from '../game/blocks';
import { getBlockIconUrl } from '../game/textures';

interface BlockIconProps {
  blockId: BlockId;
  atlasCanvas?: HTMLCanvasElement;
  size?: number;
  className?: string;
}

export const BlockIcon: React.FC<BlockIconProps> = ({
  blockId,
  atlasCanvas,
  size = 36,
  className = '',
}) => {
  if (blockId === BlockId.Air) return null;
  const def = BLOCKS[blockId];
  if (!def) return null;

  const url = getBlockIconUrl(blockId, atlasCanvas);

  return (
    <img
      src={url}
      alt={def.name}
      width={size}
      height={size}
      draggable={false}
      className={`pixelated pointer-events-none select-none ${className}`}
      style={{ width: size, height: size }}
    />
  );
};
