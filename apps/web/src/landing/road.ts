/**
 * Geometry for the hero road and the tram that rides it. Pure math, no React,
 * so the scene can sample it every frame and the numbers can be checked in
 * isolation.
 *
 * The scene is a fixed 1600x900 space. The road's centerline runs from the
 * bottom edge up toward the horizon as four cubic beziers, ending at a hut;
 * everything here is derived from that curve.
 */

export type Pt = [number, number];
export type Seg = [Pt, Pt, Pt, Pt];

export const ROAD: Seg[] = [
  [[330, 930], [540, 830], [640, 700], [820, 690]],
  [[820, 690], [980, 680], [1000, 600], [1080, 575]],
  [[1080, 575], [1150, 555], [1230, 600], [1290, 585]],
  // A last level stretch to the hut. Kept short so the stop stays on screen
  // at laptop widths, where the sides of the scene are cropped.
  [[1290, 585], [1330, 575], [1365, 572], [1402, 574]],
];

export function cubic([p0, p1, p2, p3]: Seg, t: number): Pt {
  const u = 1 - t;
  const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return [
    a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
    a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1],
  ];
}

export function cubicTangent([p0, p1, p2, p3]: Seg, t: number): Pt {
  const u = 1 - t;
  return [
    3 * u * u * (p1[0] - p0[0]) + 6 * u * t * (p2[0] - p1[0]) + 3 * t * t * (p3[0] - p2[0]),
    3 * u * u * (p1[1] - p0[1]) + 6 * u * t * (p2[1] - p1[1]) + 3 * t * t * (p3[1] - p2[1]),
  ];
}

/** Road width in scene units at `along` (0 = bottom edge, 1 = horizon). */
export function roadWidth(along: number): number {
  return 12 + 250 * Math.pow(1 - along, 1.7);
}

/**
 * How big the tram is drawn at `along`. Follows the road's taper so the tram
 * always fills about the same share of the lane, with a floor so it stays
 * legible when it pulls up at the hut.
 */
export function vehicleScale(along: number): number {
  return 0.26 + 0.74 * Math.pow(1 - along, 1.6);
}

/** One point on the centerline, with its arc length from the bottom edge. */
export interface Sample {
  s: number;
  x: number;
  y: number;
  /** Unit normal (left of travel). */
  nx: number;
  ny: number;
  /** Heading in radians, screen coordinates (y down). */
  ang: number;
  along: number;
}

function buildRoute(steps = 48): Sample[] {
  const out: Sample[] = [];
  let s = 0;
  let prev: Pt | null = null;
  ROAD.forEach((seg, si) => {
    for (let i = si === 0 ? 0 : 1; i <= steps; i++) {
      const t = i / steps;
      const [x, y] = cubic(seg, t);
      const [dx, dy] = cubicTangent(seg, t);
      const len = Math.hypot(dx, dy) || 1;
      if (prev) s += Math.hypot(x - prev[0], y - prev[1]);
      out.push({ s, x, y, nx: -dy / len, ny: dx / len, ang: Math.atan2(dy, dx), along: (si + t) / ROAD.length });
      prev = [x, y];
    }
  });
  return out;
}

export const ROUTE: Sample[] = buildRoute();
export const ROUTE_LENGTH = ROUTE[ROUTE.length - 1].s;

/** Interpolated centerline sample at arc length `s`, clamped to the route. */
export function sampleAt(s: number): Sample {
  const c = Math.min(Math.max(s, 0), ROUTE_LENGTH);
  let lo = 0, hi = ROUTE.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (ROUTE[mid].s <= c) lo = mid;
    else hi = mid;
  }
  const a = ROUTE[lo], b = ROUTE[hi];
  const t = b.s === a.s ? 0 : (c - a.s) / (b.s - a.s);
  const mix = (p: number, q: number) => p + (q - p) * t;
  return {
    s: c,
    x: mix(a.x, b.x),
    y: mix(a.y, b.y),
    nx: mix(a.nx, b.nx),
    ny: mix(a.ny, b.ny),
    ang: mix(a.ang, b.ang),
    along: mix(a.along, b.along),
  };
}

const f = (n: number) => n.toFixed(1);

/**
 * Sweep a band along the centerline: `offset` shifts it sideways and `width`
 * sets its thickness, both as functions of the local road width so they
 * taper with perspective. Returns one closed path.
 */
export function sweep(offset: (w: number) => number, width: (w: number) => number): string {
  const left: Pt[] = [];
  const right: Pt[] = [];
  for (const p of ROUTE) {
    const w = roadWidth(p.along);
    const o = offset(w);
    const h = width(w) / 2;
    const cx = p.x + p.nx * o, cy = p.y + p.ny * o;
    left.push([cx + p.nx * h, cy + p.ny * h]);
    right.push([cx - p.nx * h, cy - p.ny * h]);
  }
  const pts = [...left, ...right.reverse()];
  return "M" + pts.map(([x, y]) => `${f(x)} ${f(y)}`).join(" L") + " Z";
}

export const ROAD_D = sweep(() => 0, (w) => w);

/**
 * Center-line dashes. Length, gap and thickness all shrink with the road so
 * they read as evenly spaced paint receding into the distance, and give the
 * tram's speed something to be measured against.
 */
export function centerDashes(): string {
  const parts: string[] = [];
  let s = 18;
  while (s < ROUTE_LENGTH - 10) {
    const a = sampleAt(s);
    const w = roadWidth(a.along);
    const len = 4 + 0.14 * w;
    const b = sampleAt(Math.min(s + len, ROUTE_LENGTH));
    const h = Math.max(0.5, 0.011 * w);
    parts.push(
      `M${f(a.x + a.nx * h)} ${f(a.y + a.ny * h)} L${f(b.x + b.nx * h)} ${f(b.y + b.ny * h)} ` +
        `L${f(b.x - b.nx * h)} ${f(b.y - b.ny * h)} L${f(a.x - a.nx * h)} ${f(a.y - a.ny * h)} Z`,
    );
    s += len + 6 + 0.2 * w;
  }
  return parts.join(" ");
}

export const DASHES_D = centerDashes();

/* Tram motion ---------------------------------------------------------------
   The tram moves at a constant speed in the world. On screen that speed is
   multiplied by its scale, so it covers ground quickly in the foreground and
   slows as it recedes, the way perspective actually behaves. Near the hut it
   brakes at a constant rate and comes to rest. */

/** Cruising speed, scene units per second at the near edge (scale 1). */
export const WORLD_SPEED = 48;
/** Braking rate in the same world units per second squared. */
export const BRAKE_DECEL = 7;
/** Wheel radius in the tram's own units; turns world distance into rotation. */
export const WHEEL_RADIUS = 9;
/** Where the tram comes to rest: just short of the road's end, by the hut. */
export const STOP_S = ROUTE_LENGTH - 9;
/** Seconds the tram waits at the hut before it fades out. */
export const DWELL_SECONDS = 4;
/** Seconds the fade-out takes. */
export const DEPART_SECONDS = 1;
/** Seconds the road sits empty between trips. */
export const REST_SECONDS = 2;
/** Where the tram parks when motion is disabled. */
export const STATIC_S = ROUTE_LENGTH * 0.22;

export interface Pose {
  transform: string;
  scale: number;
}

/** Where and how large the tram is at arc length `s`. */
export function poseAt(s: number): Pose {
  const p = sampleAt(s);
  const k = vehicleScale(p.along);
  // A side-view sprite on a receding road: follow only part of the slope so
  // it reads as climbing without keeling over on the steep first bend.
  const tilt = (p.ang * 180) / Math.PI * 0.35;
  return {
    transform: `translate(${p.x.toFixed(2)} ${(p.y - 3 * k).toFixed(2)}) rotate(${tilt.toFixed(2)}) scale(${k.toFixed(4)})`,
    scale: k,
  };
}

/**
 * World speed at arc length `s`: cruising, or whatever speed lets a constant
 * deceleration bring the tram to rest exactly at the stop. The remaining
 * screen distance is divided by the local scale to get world distance.
 */
export function worldSpeedAt(s: number): number {
  const p = sampleAt(s);
  const k = vehicleScale(p.along);
  const remaining = Math.max(0, STOP_S - s) / k;
  return Math.min(WORLD_SPEED, Math.sqrt(2 * BRAKE_DECEL * remaining));
}

/** Integrate one frame. Returns the new arc length and the world speed used. */
export function advance(s: number, dt: number): { s: number; v: number } {
  const v = worldSpeedAt(s);
  const k = vehicleScale(sampleAt(s).along);
  return { s: Math.min(STOP_S, s + v * k * dt), v };
}

/* The hut ------------------------------------------------------------------- */

export interface HutPlacement {
  x: number;
  y: number;
  scale: number;
}

/**
 * The hut stands on the far side of the road, a little past where the tram
 * stops, and is scaled to the same depth so it and the tram agree on size.
 */
export function hutPlacement(): HutPlacement {
  const p = sampleAt(STOP_S + 4);
  const k = vehicleScale(p.along);
  const clearance = roadWidth(p.along) / 2 + 30 * k;
  // The normal points to the left of travel, which is toward the viewer
  // here (screen y grows downward); step the other way to get behind the road.
  return { x: p.x - p.nx * clearance, y: p.y - p.ny * clearance, scale: k * 1.5 };
}

export const HUT = hutPlacement();
