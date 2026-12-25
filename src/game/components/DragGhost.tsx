import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { pieceNode } from '../heldPiece';

/**
 * What the hand is carrying. Its place, tilt and shadow are painted by heldPiece, not by React.
 * It hangs from the game itself: a panel with an effect on it would shift and clip it.
 */
export function DragGhost({ className, children }: { className: string; children: ReactNode }) {
  return createPortal(<div ref={pieceNode} className={`drag-ghost ${className}`} aria-hidden="true">
    <i className="drag-shadow"/>
    <div className="drag-body">{children}</div>
  </div>, document.querySelector('.storybook-game') ?? document.body);
}
