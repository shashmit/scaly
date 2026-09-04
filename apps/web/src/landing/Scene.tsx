import { useEffect, useRef, useState } from "react";
import {
  DASHES_D,
  DEPART_SECONDS,
  DWELL_SECONDS,
  HEAVE_DAMPING,
  HEAVE_FREQ,
  HEAVE_GAIN,
  HUT,
  PITCH_DAMPING,
  PITCH_FREQ,
  PITCH_GAIN,
  REST_SECONDS,
  ROAD_D,
  STATIC_S,
  STOP_W,
  WHEEL_RADIUS,
  WORLD_SPEED,
  advance,
  brakePitch,
  poseAt,
  roughness,
  stepSpring,
  worldSpeedAt,
  type Spring,
} from "./road";

/**
 * The landing hero landscape: cobalt sky, a low sun, cream cumulus, blue
 * ridges, orange and green hills, and a cream road that winds from the bottom
 * edge up toward the horizon, ending at a small hut. A tram rides the road,
 * pulls up at the hut, waits, and the next one sets out.
 *
 * Everything is drawn in a fixed 1600x900 space and sliced to fill the hero,
 * so the composition stays put at every viewport size.
 */

function usePrefersReducedMotion() {
  const [reduce, setReduce] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduce(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return reduce;
}

interface TramRefs {
  svg: React.RefObject<SVGSVGElement>;
  vehicle: React.RefObject<SVGGElement>;
  body: React.RefObject<SVGGElement>;
  wheels: React.RefObject<SVGGElement>[];
}

type Phase = "travel" | "dwell" | "depart" | "rest";

/**
 * Drives the tram from a single clock. The tram keeps a constant speed in the
 * world; its screen speed and size both follow its depth along the road, so it
 * hurries past in the foreground and slows as it recedes. Near the hut it
 * brakes to a stop, waits, fades out, and a fresh tram sets out from the
 * bottom. World distance turns the wheels. The body rides on two damped
 * springs, heave and pitch, that the road surface shakes while the tram moves
 * and that settle once it stops; braking dips the nose and lets it rock back.
 * Runs only while the hero is on screen, and writes straight to the DOM so
 * React never re-renders.
 */
function useTramMotion({ svg, vehicle, body, wheels }: TramRefs, enabled: boolean) {
  useEffect(() => {
    const svgEl = svg.current, car = vehicle.current, cab = body.current;
    const wheelEls = wheels.map((w) => w.current);
    if (!svgEl || !car || !cab || wheelEls.some((w) => !w)) return;
    if (!enabled) {
      // Motion was switched off after the loop had already moved the tram:
      // park it where the static render puts it.
      car.setAttribute("transform", poseAt(STATIC_S).transform);
      car.setAttribute("opacity", "1");
      cab.removeAttribute("transform");
      for (const w of wheelEls) w!.removeAttribute("transform");
      return;
    }

    let phase: Phase = "travel";
    let timer = 0; // seconds left in the current dwell / depart / rest phase
    let w = 0; // distance travelled in the world; drives wheels and the ride
    let s = 0; // the matching arc length along the route, in scene units
    let v = worldSpeedAt(0); // world speed; already cruising as it enters
    let heave: Spring = { x: 0, v: 0 }; // body rise and fall, tram units
    let pitch: Spring = { x: 0, v: 0 }; // body pitch, degrees, nose down positive
    let last = 0;
    let frame = 0;

    const place = (opacity: number) => {
      car.setAttribute("transform", poseAt(s).transform);
      car.setAttribute("opacity", opacity.toFixed(3));
      cab.setAttribute("transform", `translate(0 ${heave.x.toFixed(2)}) rotate(${pitch.x.toFixed(2)})`);

      const deg = ((w / WHEEL_RADIUS) * 180) / Math.PI;
      const rot = `rotate(${(deg % 360).toFixed(1)})`;
      for (const el of wheelEls) el!.setAttribute("transform", rot);
    };

    // Advance the suspension. The road surface shakes the body in proportion
    // to speed, so the shaking dies away as the tram slows; acceleration sets
    // where the pitch spring wants to rest, so braking dips the nose and the
    // spring rocks it back once the tram is still.
    const ride = (dt: number, accel: number) => {
      const shake = v / WORLD_SPEED;
      heave = stepSpring(heave, dt, HEAVE_FREQ, HEAVE_DAMPING, 0, roughness(w) * shake * HEAVE_GAIN);
      pitch = stepSpring(pitch, dt, PITCH_FREQ, PITCH_DAMPING, brakePitch(accel), roughness(w * 0.61 + 40) * shake * PITCH_GAIN);
    };

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      // Cap the step so a background tab doesn't teleport the tram on return.
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;

      switch (phase) {
        case "travel": {
          const next = advance(w, dt);
          const accel = (next.v - v) / dt;
          w = next.w;
          s = next.s;
          v = next.v;
          ride(dt, accel);
          place(1);
          if (w >= STOP_W) {
            phase = "dwell";
            timer = DWELL_SECONDS;
          }
          return;
        }
        case "dwell": {
          ride(dt, 0);
          place(1);
          timer -= dt;
          if (timer <= 0) {
            phase = "depart";
            timer = DEPART_SECONDS;
          }
          return;
        }
        case "depart": {
          timer -= dt;
          ride(dt, 0);
          place(Math.max(0, timer / DEPART_SECONDS));
          if (timer <= 0) {
            phase = "rest";
            timer = REST_SECONDS;
          }
          return;
        }
        case "rest": {
          timer -= dt;
          if (timer <= 0) {
            phase = "travel";
            w = 0;
            s = 0;
            v = worldSpeedAt(0);
            heave = { x: 0, v: 0 };
            pitch = { x: 0, v: 0 };
            place(1);
          }
          return;
        }
      }
    };

    const start = () => {
      if (frame) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
    };

    place(1);
    const io = new IntersectionObserver(([entry]) => (entry.isIntersecting ? start() : stop()));
    io.observe(svgEl);
    return () => {
      stop();
      io.disconnect();
    };
    // Refs are stable; the loop only needs to restart if motion is toggled.
  }, [enabled]);
}

function Cloud({ x, y, s }: { x: number; y: number; s: number }) {
  // A cumulus is a cluster of circles on a flat base. Scaled about its base
  // so a row of them shares one horizon.
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} fill="url(#lp-cloud)">
      <circle cx="-62" cy="-22" r="40" />
      <circle cx="-24" cy="-48" r="54" />
      <circle cx="32" cy="-44" r="50" />
      <circle cx="74" cy="-18" r="38" />
      <circle cx="4" cy="-12" r="58" />
      <rect x="-104" y="-30" width="184" height="30" />
    </g>
  );
}

function Hut() {
  // A small cottage in the tram's colours: cream walls, the same red as the
  // tram's stripe on the roof, ink door and windows, one lit window. Drawn
  // with its floor on y=0 and centered on x=0, like the tram.
  return (
    <g>
      <ellipse cx="4" cy="2" rx="76" ry="8" fill="#0B1233" opacity="0.3" />
      {/* Chimney */}
      <rect x="30" y="-104" width="16" height="34" fill="#9A2E1E" />
      <rect x="27" y="-108" width="22" height="7" rx="2" fill="#7E2416" />
      {/* Walls */}
      <rect x="-58" y="-62" width="116" height="62" fill="#F3DDB3" />
      <rect x="-58" y="-62" width="116" height="6" fill="#E3BC82" />
      {/* Roof */}
      <path d="M-70 -60 L0 -112 L70 -60 Z" fill="#9A2E1E" />
      <path d="M-70 -60 L0 -112 L70 -60 L70 -54 L0 -104 L-70 -54 Z" fill="#7E2416" />
      {/* Door */}
      <rect x="-14" y="-40" width="28" height="40" rx="3" fill="#22306A" />
      <circle cx="8" cy="-20" r="1.8" fill="#E9D1A2" />
      {/* Windows: one dark, one lit */}
      <rect x="-48" y="-46" width="22" height="20" rx="2" fill="#22306A" />
      <rect x="26" y="-46" width="22" height="20" rx="2" fill="#F7E7BC" />
      <path d="M37 -46v20M26 -36h22" stroke="#9A2E1E" strokeWidth="2" />
      {/* Step */}
      <rect x="-20" y="-3" width="40" height="5" rx="2" fill="#2A1B14" />
    </g>
  );
}

function Wheel() {
  // Hub and spokes give the rotation something to show.
  return (
    <g>
      <circle r={WHEEL_RADIUS} fill="#1A120E" />
      <path d="M-6.5 0H6.5M0 -6.5V6.5" stroke="#E9D1A2" strokeWidth="1.6" strokeLinecap="round" />
      <circle r="2.4" fill="#E9D1A2" />
    </g>
  );
}

const WINDOWS = [-56, -32, -8, 16, 40];

interface TramProps {
  body: React.RefObject<SVGGElement>;
  wheels: React.RefObject<SVGGElement>[];
}

function Tram({ body, wheels }: TramProps) {
  // Drawn with its wheels on y=0 and centered on x=0, so scaling shrinks it
  // toward the road surface as it travels away. The body is its own group so
  // it can ride on springs while the wheels stay on the road.
  return (
    <g>
      <ellipse cx="0" cy="1" rx="78" ry="7" fill="#0B1233" opacity="0.35" />
      <g ref={body}>
        <line x1="0" y1="-92" x2="0" y2="-106" stroke="#E9D1A2" strokeWidth="3" />
        <line x1="-12" y1="-106" x2="12" y2="-106" stroke="#E9D1A2" strokeWidth="3" strokeLinecap="round" />
        <rect x="-66" y="-94" width="132" height="14" rx="7" fill="#E9D1A2" />
        <rect x="-64" y="-84" width="128" height="54" rx="5" fill="#F3DDB3" />
        {WINDOWS.map((wx) => (
          <rect key={wx} x={wx} y="-78" width="18" height="24" rx="2" fill="#22306A" />
        ))}
        <rect x="-64" y="-50" width="128" height="20" fill="#9A2E1E" />
        <rect x="-64" y="-30" width="128" height="6" fill="#F3DDB3" />
        <circle cx="0" cy="-40" r="5" fill="#F7E7BC" />
        <rect x="-56" y="-24" width="112" height="10" fill="#2A1B14" />
      </g>
      <g transform="translate(-38 -9)">
        <g ref={wheels[0]}>
          <Wheel />
        </g>
      </g>
      <g transform="translate(38 -9)">
        <g ref={wheels[1]}>
          <Wheel />
        </g>
      </g>
    </g>
  );
}

export function Scene() {
  const reduceMotion = usePrefersReducedMotion();
  const svgRef = useRef<SVGSVGElement>(null);
  const vehicleRef = useRef<SVGGElement>(null);
  const bodyRef = useRef<SVGGElement>(null);
  const wheelRefs = [useRef<SVGGElement>(null), useRef<SVGGElement>(null)];
  useTramMotion({ svg: svgRef, vehicle: vehicleRef, body: bodyRef, wheels: wheelRefs }, !reduceMotion);

  const parked = poseAt(STATIC_S);

  return (
    <svg
      ref={svgRef}
      className="lp-scene"
      viewBox="0 0 1600 900"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="lp-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0F1E9A" />
          <stop offset="0.6" stopColor="#1A2FB8" />
          <stop offset="1" stopColor="#2342CC" />
        </linearGradient>
        <radialGradient id="lp-sun">
          <stop offset="0" stopColor="#F8E8C6" stopOpacity="0.9" />
          <stop offset="0.35" stopColor="#F3D9A6" stopOpacity="0.45" />
          <stop offset="1" stopColor="#F3D9A6" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="lp-cloud" gradientUnits="userSpaceOnUse" x1="0" y1="230" x2="0" y2="480">
          <stop offset="0" stopColor="#F8E8C6" />
          <stop offset="1" stopColor="#E3BC82" />
        </linearGradient>
        <linearGradient id="lp-road" gradientUnits="userSpaceOnUse" x1="0" y1="560" x2="0" y2="920">
          <stop offset="0" stopColor="#EBD1A0" />
          <stop offset="1" stopColor="#F6E2B9" />
        </linearGradient>
      </defs>

      {/* Sky */}
      <rect width="1600" height="900" fill="url(#lp-sky)" />

      {/* Morning sun, high in the open sky top-right, clear of the cards */}
      <circle cx="1460" cy="150" r="190" fill="url(#lp-sun)" />
      <circle cx="1460" cy="150" r="46" fill="#F8E8C6" />

      {/* Birds in the open sky top-left, drifting slowly (see .lp-birds) */}
      <g className="lp-birds" stroke="#F3DDB3" strokeWidth="3" fill="none" strokeLinecap="round">
        <path d="M330 112 q6 -7 12 0 q6 -7 12 0" />
        <path d="M362 100 q6 -7 12 0 q6 -7 12 0" />
        <path d="M386 116 q5 -6 10 0 q5 -6 10 0" />
      </g>

      {/* Cloud bank along the horizon, one tall cumulus in the middle */}
      <Cloud x={-20} y={472} s={0.9} />
      <Cloud x={190} y={470} s={1.15} />
      <Cloud x={420} y={472} s={0.95} />
      <Cloud x={880} y={470} s={2.25} />
      <Cloud x={1180} y={470} s={1.05} />
      <Cloud x={1400} y={472} s={1.2} />
      <Cloud x={1600} y={472} s={0.9} />

      {/* Far ridges */}
      <path d="M0 490 C 200 470 350 500 520 485 S 850 455 1000 470 S 1300 450 1600 480 L1600 640 L0 640 Z" fill="#2E4FD9" />
      <path d="M0 520 C 250 505 400 530 600 515 S 900 495 1100 505 S 1400 480 1600 510 L1600 660 L0 660 Z" fill="#1D3BB8" />

      {/* Orange hills */}
      <path d="M0 560 C 180 520 380 530 560 570 S 800 600 920 640 L920 740 L0 740 Z" fill="#D4581C" />
      <path d="M960 545 C 1150 505 1320 500 1600 532 L1600 660 L960 660 Z" fill="#CF521A" />

      {/* Green hills */}
      <path d="M0 640 C 250 590 500 580 760 620 S 1100 620 1300 580 S 1500 560 1600 575 L1600 900 L0 900 Z" fill="#1B5233" />
      <path d="M1000 900 C 1100 780 1350 720 1600 700 L1600 900 Z" fill="#16492B" />
      <path d="M0 790 C 150 740 300 760 440 820 S 620 900 720 900 L0 900 Z" fill="#134126" />

      {/* The hut at the end of the line, on the far side of the road */}
      <g transform={`translate(${HUT.x.toFixed(1)} ${HUT.y.toFixed(1)}) scale(${HUT.scale.toFixed(3)})`}>
        <Hut />
      </g>

      {/* Road */}
      <path d={ROAD_D} fill="url(#lp-road)" />
      <path d={DASHES_D} fill="#0B1233" opacity="0.14" />

      {/* Tram */}
      <g ref={vehicleRef} transform={parked.transform} opacity="1">
        <Tram body={bodyRef} wheels={wheelRefs} />
      </g>
    </svg>
  );
}
