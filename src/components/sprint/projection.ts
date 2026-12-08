import { courseSpacing } from "../../lib/sprint/course";

// At this plane even the roof of the shuttle projects below the viewport.
export const nearZ = -courseSpacing.visibleBehind;
export const scaleAt = (z: number) => 20 / (20 + z);

export class Projection {
  readonly horizon: number;
  readonly laneWidth: number;
  readonly meterHeight: number;

  constructor(readonly width: number, readonly height: number) {
    this.horizon = height * 0.29;
    this.laneWidth = Math.min(width * 0.28, height * 0.355);
    this.meterHeight = Math.min(this.laneWidth * 0.66, height * 0.145);
  }

  x(lane: number, scale: number) { return this.width / 2 + lane * this.laneWidth * scale; }
  y(meters: number, scale: number) { return this.horizon + (this.height * 0.55 - meters * this.meterHeight) * scale; }
}

export function quad(c: CanvasRenderingContext2D, color: string, x1: number, y1: number,
    x2: number, y2: number, x3: number, y3: number, x4: number, y4: number) {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(x1, y1); c.lineTo(x2, y2); c.lineTo(x3, y3); c.lineTo(x4, y4);
  c.closePath(); c.fill();
}

export function rect(c: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number) {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
}

export function ground(c: CanvasRenderingContext2D, p: Projection, left: number, right: number,
    near: number, far: number, height: number, color: string) {
  quad(c, color, p.x(left, near), p.y(height, near), p.x(right, near), p.y(height, near),
    p.x(right, far), p.y(height, far), p.x(left, far), p.y(height, far));
}
