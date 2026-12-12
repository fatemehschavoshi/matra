/** FR-34 / FR-36: normalized page coordinate transformations. */
import { pointRotate } from './state.mjs?v=1.4.2';

export function transformRect(r, angle) { const a = pointRotate({ x: r.x, y: r.y }, angle), b = pointRotate({ x: r.x + r.width, y: r.y + r.height }, angle); return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) }; }
