// Multi-touch routing. React Native's responder system only supports one
// active touchable at a time, so the wheel screen feeds ALL raw touches into
// this router instead. A touch is owned by the zone it started in and keeps
// that ownership until released (so sliding on a pedal never leaks to buttons).

import type { Rect, Zone } from './layout';

export interface TouchPoint {
  identifier: string;
  pageX: number;
  pageY: number;
}

export interface RouterState {
  gas: number;
  brake: number;
  /** Protocol button ids currently held. */
  down: Set<string>;
  /** Hold-type zones (steer left/right) currently pressed. */
  hold: Set<string>;
  /** Position of the finger on the on-screen wheel, if any. */
  wheelTouch: { x: number; y: number } | null;
  /** UI zone ids that were newly pressed by this update. */
  uiPressed: string[];
}

export function pedalValue(rect: Rect, y: number): number {
  const v = (rect.y + rect.h - y) / rect.h; // finger at the top = full pedal
  return Math.max(0, Math.min(1, v));
}

function contains(r: Rect, x: number, y: number): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

export class TouchRouter {
  private owner = new Map<string, string>(); // touch id -> zone id
  private heldUi = new Set<string>();

  private zones: Zone[];

  constructor(zones: Zone[]) {
    this.zones = zones;
  }

  /**
   * Swap the layout (page / mode change). Touches keep their zone if it still
   * exists, so a finger resting on the same button does not re-trigger it.
   */
  setZones(zones: Zone[]): void {
    this.zones = zones;
    const ids = new Set(zones.map((z) => z.id));
    for (const [touch, zone] of [...this.owner]) if (!ids.has(zone)) this.owner.delete(touch);
    this.heldUi = new Set([...this.heldUi].filter((id) => ids.has(id)));
  }

  update(touches: TouchPoint[]): RouterState {
    const live = new Set(touches.map((t) => String(t.identifier)));
    for (const id of [...this.owner.keys()]) if (!live.has(id)) this.owner.delete(id);

    for (const t of touches) {
      const id = String(t.identifier);
      if (this.owner.has(id)) continue;
      const zone = this.zones.find((z) => contains(z.rect, t.pageX, t.pageY));
      if (zone) this.owner.set(id, zone.id);
    }

    const byId = new Map(this.zones.map((z) => [z.id, z]));
    const state: RouterState = {
      gas: 0, brake: 0, down: new Set(), hold: new Set(), wheelTouch: null, uiPressed: [],
    };
    const uiNow = new Set<string>();

    for (const t of touches) {
      const zone = byId.get(this.owner.get(String(t.identifier)) ?? '');
      if (!zone) continue;
      if (zone.kind === 'pedal') {
        const v = pedalValue(zone.rect, t.pageY);
        if (zone.id === 'gas') state.gas = Math.max(state.gas, v);
        else state.brake = Math.max(state.brake, v);
      } else if (zone.kind === 'btn') {
        state.down.add(zone.id);
      } else if (zone.kind === 'hold') {
        state.hold.add(zone.id);
      } else if (zone.kind === 'wheel') {
        state.wheelTouch = state.wheelTouch ?? { x: t.pageX, y: t.pageY };
      } else {
        uiNow.add(zone.id);
        if (!this.heldUi.has(zone.id)) state.uiPressed.push(zone.id);
      }
    }
    this.heldUi = uiNow;
    return state;
  }
}
