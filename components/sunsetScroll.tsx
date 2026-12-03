"use client";

import { useEffect, useRef } from "react";

type Rgb = [number, number, number];
type Palette = Record<"skyTop" | "skyMid" | "skyLow" | "water" | "waterDeep" | "far" | "near", string>;

// Day → golden hour → dusk → night. Each scene is reached at its `at` scroll ratio.
const SCENES: { at: number; colors: Palette }[] = [
  {
    at: 0,
    colors: {
      skyTop: "#a9c8e4", skyMid: "#dfe6e6", skyLow: "#f7e6c6",
      water: "#9fbfd6", waterDeep: "#6f93b4", far: "#8d9db0", near: "#5f7a6a",
    },
  },
  {
    at: 0.4,
    colors: {
      skyTop: "#6f86c2", skyMid: "#efb08c", skyLow: "#ffd79c",
      water: "#e3a888", waterDeep: "#6a6fa3", far: "#7a6f8f", near: "#4a4f5c",
    },
  },
  {
    at: 0.72,
    colors: {
      skyTop: "#2c2f63", skyMid: "#8c4f86", skyLow: "#f08b6b",
      water: "#7d5582", waterDeep: "#2e2c5c", far: "#3b3458", near: "#221f36",
    },
  },
  {
    at: 1,
    colors: {
      skyTop: "#070b24", skyMid: "#141c46", skyLow: "#2f3166",
      water: "#1c2148", waterDeep: "#080b22", far: "#151733", near: "#0a0b1a",
    },
  },
];

const hex = (value: string): Rgb => [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16)) as Rgb;
const PARSED = SCENES.map(({ at, colors }) => ({
  at,
  colors: Object.fromEntries(Object.entries(colors).map(([k, v]) => [k, hex(v)])) as Record<keyof Palette, Rgb>,
}));

function paletteAt(p: number) {
  const next = Math.max(1, PARSED.findIndex((scene) => scene.at >= p));
  const a = PARSED[next - 1];
  const b = PARSED[next];
  const t = (p - a.at) / (b.at - a.at || 1);
  const ease = t * t * (3 - 2 * t);
  return Object.fromEntries(
    (Object.keys(a.colors) as (keyof Palette)[]).map((key) => [
      key,
      `rgb(${a.colors[key].map((c, i) => Math.round(c + (b.colors[key][i] - c) * ease)).join(" ")})`,
    ]),
  ) as Palette;
}

const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));
const ramp = (p: number, start: number, end: number) => clamp((p - start) / (end - start));

// Deterministic star field so server and client markup match.
let seed = 7;
const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
// The scene is 1600×900; portrait screens reveal extra sky above y=0, so stars reach up there too.
const STARS = Array.from({ length: 110 }, (_, i) => ({
  x: random() * 1600,
  y: i < 70 ? random() * 470 : -random() * 1500,
  r: 0.8 + random() * 1.8,
  delay: random() * 4,
}));

// A loose Washington, DC waterfront: rowhouses, the Capitol dome and the Monument.
const WINDOWS = [
  [212, 532], [236, 532], [212, 556], [260, 556], [318, 520], [342, 520], [318, 548], [342, 572],
  [1088, 540], [1112, 540], [1136, 564], [1188, 524], [1212, 524], [1188, 556], [1236, 556],
  [1290, 548], [1314, 572], [1360, 536], [1384, 560],
];

export default function SunsetScroll() {
  const backdrop = useRef<HTMLDivElement>(null);
  const scene = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const element = backdrop.current;
    const root = document.documentElement;
    if (!element) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;

    function paint() {
      frame = 0;
      if (!element) return;
      // The whole page is one day: the top of the page is afternoon, the bottom is night.
      const travel = root.scrollHeight - window.innerHeight;
      const p = reduce.matches ? 0.62 : clamp(travel > 0 ? window.scrollY / travel : 0);
      const palette = paletteAt(p);

      for (const [key, value] of Object.entries(palette)) {
        element.style.setProperty(`--sunset-${key}`, value);
      }
      // Flip the page to its dark theme once the sky gets dark, rather than fading text through grey.
      const [r, g, b] = palette.skyTop.match(/\d+/g)!.map(Number);
      root.dataset.sky = (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.45 ? "dark" : "light";
      element.style.setProperty("--sunset-p", p.toFixed(4));
      element.style.setProperty("--sunset-sun", ramp(p, 0, 0.78).toFixed(4));
      element.style.setProperty("--sunset-glow", (1 - ramp(p, 0.55, 0.85)).toFixed(4));
      element.style.setProperty("--sunset-night", ramp(p, 0.6, 1).toFixed(4));
      element.style.setProperty("--sunset-lights", ramp(p, 0.5, 0.82).toFixed(4));
    }

    // Narrow screens keep more of the skyline in view by growing the sky instead of cropping the sides.
    function frameScene() {
      const aspect = window.innerWidth / window.innerHeight;
      if (aspect >= 16 / 9) {
        scene.current?.setAttribute("viewBox", "0 0 1600 900");
        return;
      }
      const width = aspect < 1 ? 1100 + clamp((aspect - 0.46) / 0.54) * 500 : 1600;
      const height = Math.max(900, width / aspect);
      scene.current?.setAttribute("viewBox", `${800 - width / 2} ${900 - height} ${width} ${height}`);
    }

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const onResize = () => {
      frameScene();
      schedule();
    };

    frameScene();
    paint();
    // The page grows as images load, which changes how far through the day each scroll position is.
    const resizeObserver = new ResizeObserver(schedule);
    resizeObserver.observe(document.body);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", onResize);
    reduce.addEventListener("change", schedule);
    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      delete root.dataset.sky;
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", onResize);
      reduce.removeEventListener("change", schedule);
    };
  }, []);

  return (
    <div ref={backdrop} className="sunset" aria-hidden="true">
      <svg
        ref={scene}
        className="sunset-scene"
        viewBox="0 0 1600 900"
        preserveAspectRatio="xMidYMax slice"
      >
        <defs>
          <linearGradient id="sunset-sky" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="600">
            <stop offset="0" stopColor="var(--sunset-skyTop)" />
            <stop offset="0.62" stopColor="var(--sunset-skyMid)" />
            <stop offset="1" stopColor="var(--sunset-skyLow)" />
          </linearGradient>
          <linearGradient id="sunset-water" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--sunset-water)" />
            <stop offset="1" stopColor="var(--sunset-waterDeep)" />
          </linearGradient>
          <radialGradient id="sunset-halo">
            <stop offset="0" stopColor="#fff2c8" stopOpacity="0.9" />
            <stop offset="0.35" stopColor="#ffc27a" stopOpacity="0.45" />
            <stop offset="1" stopColor="#ff9a6a" stopOpacity="0" />
          </radialGradient>
          <mask id="sunset-crescent">
            <rect x="1240" y="120" width="100" height="100" fill="#fff" />
            <circle cx="1304" cy="160" r="30" fill="#000" />
          </mask>
          <clipPath id="sunset-above-horizon">
            <rect width="1600" height="600" />
          </clipPath>
        </defs>
        <rect y="-2000" width="1600" height="2600" fill="url(#sunset-sky)" />
        <g className="sunset-stars">
          {STARS.map((star, i) => (
            <circle
              key={i}
              cx={star.x.toFixed(1)}
              cy={star.y.toFixed(1)}
              r={star.r.toFixed(2)}
              style={{ animationDelay: `${star.delay.toFixed(2)}s` }}
            />
          ))}
        </g>
        <g className="sunset-moon">
          <circle cx="1290" cy="170" r="34" fill="#f4efe1" mask="url(#sunset-crescent)" />
        </g>
        <g clipPath="url(#sunset-above-horizon)">
          <g className="sunset-sun">
            <circle cx="800" cy="300" r="190" fill="url(#sunset-halo)" />
            <circle cx="800" cy="300" r="74" fill="#ffe3a6" />
          </g>
        </g>
        {/* Far shore: Capitol dome, Monument, rowhouses */}
        <path
          fill="var(--sunset-far)"
          d="M0 600V560h60v-18h50v18h40v-30h70v30h40v-42h80v42h60v-22h60v22h80V546h46v-30h8v-20h28v20h8v30h46v54h20V532h12l14-12 14 12h12v68h46v-28h40v28h60v-12h20v-262l8-18 8 18v262h20v12h70v-30h80v30h90v-50h80v50h50v-32h70v32h60v-20h60v20h76v40z"
        />
        <g className="sunset-capitol" fill="var(--sunset-far)">
          <rect x="410" y="542" width="150" height="58" />
          <rect x="452" y="520" width="66" height="24" />
          <path d="M448 522a37 37 0 0 1 74 0z" />
          <rect x="481" y="470" width="8" height="18" />
        </g>
        <g className="sunset-windows">
          {WINDOWS.map(([x, y], i) => (
            <rect key={i} x={x} y={y} width="10" height="14" rx="1.5" style={{ transitionDelay: `${(i % 7) * 40}ms` }} />
          ))}
        </g>
        <rect y="600" width="1600" height="300" fill="url(#sunset-water)" />
        <g className="sunset-reflection" fill="#ffe0a3">
          {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <rect
              key={i}
              x={800 - (70 - i * 6)}
              y={616 + i * 26}
              width={(70 - i * 6) * 2}
              height="4"
              rx="2"
              style={{ animationDelay: `${i * 0.3}s` }}
            />
          ))}
        </g>
        <g className="sunset-moonlight" fill="#e9e6ff">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <rect key={i} x={1290 - (34 - i * 4)} y={620 + i * 30} width={(34 - i * 4) * 2} height="3" rx="1.5" />
          ))}
        </g>
        <g className="sunset-boat">
          <path d="M-34 0h68l-12 12h-44z" fill="var(--sunset-near)" />
          <path d="M0-4V-62L30-4z" fill="#f6f1e7" />
          <path d="M-3-4V-46L-26-4z" fill="#ebe3d6" />
        </g>
        {/* Near shore: hills and cypress trees */}
        <path fill="var(--sunset-near)" d="M0 900V640c90-40 210-60 330-40 70 12 120 40 170 80 60 48 40 120 30 220z" />
        <path fill="var(--sunset-near)" d="M1600 900V620c-110-30-230-30-330 6-70 26-110 70-130 130-16 50-10 100 0 144z" />
        <g fill="var(--sunset-near)">
          <path d="M92 640c-14-60-6-120 12-150 18 30 26 90 12 150z" />
          <path d="M150 628c-12-50-4-100 10-124 14 24 22 74 10 124z" />
          <path d="M1430 610c-14-60-6-120 12-150 18 30 26 90 12 150z" />
          <path d="M1492 618c-12-48-4-96 10-118 14 22 22 70 10 118z" />
        </g>
      </svg>
    </div>
  );
}
