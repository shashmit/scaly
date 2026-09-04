import { expect, test } from "bun:test";
import {
  BRAKE_DECEL,
  ROUTE_LENGTH,
  STOP_S,
  STOP_W,
  WORLD_SPEED,
  advance,
  arcAtWorld,
  brakePitch,
  roughness,
  sampleAt,
  stepSpring,
} from "./road";

test("world distance and arc length are inverses of each other", () => {
  for (const s of [0, 40, ROUTE_LENGTH * 0.3, ROUTE_LENGTH * 0.7, STOP_S, ROUTE_LENGTH]) {
    expect(arcAtWorld(sampleAt(s).w)).toBeCloseTo(s, 3);
  }
});

test("world distance grows faster than arc length as the road recedes", () => {
  // Scale shrinks toward the horizon, so each screen unit is more world units.
  const near = sampleAt(20).w / 20;
  const far = (sampleAt(ROUTE_LENGTH).w - sampleAt(ROUTE_LENGTH - 20).w) / 20;
  expect(far).toBeGreaterThan(near);
});

test("the tram cruises at constant world speed, brakes at a constant rate and stops at the hut", () => {
  let w = 0;
  let v = WORLD_SPEED;
  let braking = false;
  let elapsed = 0;
  const dt = 1 / 60;
  while (w < STOP_W && elapsed < 120) {
    const next = advance(w, dt);
    expect(next.s).toBeLessThanOrEqual(STOP_S + 1e-9);
    if (braking) {
      // Speed never rises again once braking has begun.
      expect(next.v).toBeLessThanOrEqual(v + 1e-9);
      // And the deceleration holds the constant rate while still moving.
      if (next.v > 2) expect((v - next.v) / dt).toBeCloseTo(BRAKE_DECEL, 0);
    } else if (next.v >= WORLD_SPEED - 1e-9) {
      expect(next.w - w).toBeCloseTo(WORLD_SPEED * dt, 9);
    } else {
      // The frame that crosses into braking is only partly braked; start
      // checking the rate from the next one.
      braking = true;
    }
    v = next.v;
    w = next.w;
    elapsed += dt;
  }
  expect(w).toBeCloseTo(STOP_W, 6);
  expect(arcAtWorld(w)).toBeCloseTo(STOP_S, 6);
  expect(elapsed).toBeLessThan(120);
});

test("a disturbed spring settles back to its target when left alone", () => {
  let sp = { x: 3, v: 0 };
  let overshot = false;
  for (let i = 0; i < 300; i++) {
    sp = stepSpring(sp, 1 / 60, 1.6, 0.35);
    if (sp.x < 0) overshot = true;
  }
  // Underdamped: it swings through rest at least once before settling.
  expect(overshot).toBe(true);
  expect(Math.abs(sp.x)).toBeLessThan(1e-3);
  expect(Math.abs(sp.v)).toBeLessThan(1e-3);
});

test("a spring stays stable across a slow frame", () => {
  let sp = { x: 1, v: 0 };
  for (let i = 0; i < 40; i++) sp = stepSpring(sp, 0.1, 1.6, 0.35);
  expect(Math.abs(sp.x)).toBeLessThan(1e-2);
});

test("braking dips the nose and acceleration lifts it, within the cap", () => {
  expect(brakePitch(-BRAKE_DECEL)).toBeGreaterThan(0);
  expect(brakePitch(BRAKE_DECEL)).toBeLessThan(0);
  expect(brakePitch(-1000)).toBe(4);
  expect(brakePitch(1000)).toBe(-4);
  expect(brakePitch(0)).toBeCloseTo(0);
});

test("the road surface is bounded and roughly balanced", () => {
  let sum = 0;
  const n = 20000;
  for (let i = 0; i < n; i++) {
    const r = roughness(i * 0.37);
    expect(Math.abs(r)).toBeLessThanOrEqual(1.9);
    sum += r;
  }
  expect(Math.abs(sum / n)).toBeLessThan(0.05);
});
