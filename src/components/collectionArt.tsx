import type { ReactElement } from "react";

const accent = "var(--art-accent)";
const ground = "var(--art-ground)";
const ink = "var(--art-ink)";

// One irregular ridge, repeated around an off-centre summit.
const ridge = "M-88 2C-92-24-57-34-42-50S-4-69 21-47S41-33 65-27S96-1 79 22S51 55 25 53S2 38-24 44S-79 49-80 28S-85 15-88 2Z";

export const coverArt = new Map<string, ReactElement>([
  ["cutout", <svg viewBox="0 0 240 120" aria-hidden="true">
    <circle cx="100" cy="60" r="53" fill={accent} />
    <path d="M103 28h74v74h-74z" fill="currentColor" />
    <path d="M103 102V49a53 53 0 0 1 53 53z" fill={ground} />
  </svg>],
  ["listing", <svg viewBox="0 0 240 120" aria-hidden="true" fontFamily="monospace" fontSize="11">
    <g fill="currentColor">
      <text x="18" y="26">fn index(deck)</text>
      <text x="32" y="44">let page = 0</text>
      <text x="32" y="80">yield page</text>
      <text x="18" y="98">end</text>
    </g>
    <path d="M19 52v11" stroke={accent} strokeWidth="2"/>
    <text x="32" y="62" fill={accent}>read(deck, page)</text>
  </svg>],
  ["watershed", <svg viewBox="0 0 240 120" aria-hidden="true">
    <g transform="translate(139 52) rotate(-15)" fill="none">
      {[1.68, 1.45, 1.22, .99, .76, .53, .3].map((scale, i) =>
        <path key={scale} d={ridge} transform={`scale(${scale})`} vectorEffect="non-scaling-stroke"
          stroke={i === 4 ? accent : ink} strokeWidth={i === 4 ? 1.7 : 1} />)}
    </g>
  </svg>],
  ["headland", <svg viewBox="0 0 240 120" preserveAspectRatio="none" aria-hidden="true">
    <path d="M0 120Q74 110 119 56Q167 1 240 8V120Z" fill={accent} />
    <path d="M48 120Q126 116 179 71Q205 48 240 44V120Z" fill="currentColor" />
  </svg>],
]);

export const frameArt = new Map<string, ReactElement>([
  ["offset", <g fill="none" strokeWidth="3">
    <circle cx="21.3" cy="21.5" r="16.9" stroke="currentColor" />
    <circle cx="18.6" cy="18.5" r="16.9" stroke={accent} />
  </g>],
  ["brackets", <path d="M2 12V2h10m16 0h10v10m0 16v10H28m-16 0H2V28" fill="none" stroke={accent} strokeWidth="2.4" />],
  ["intervals", <circle cx="20" cy="20" r="18.4" fill="none" stroke={accent} strokeWidth="2.7"
    pathLength="100" strokeDasharray="40 7 24 8 15 6" transform="rotate(-103 20 20)" />],
  ["aperture", <path d="M35.7 11.3a18 18 0 1 0 2.2 10.6" fill="none" stroke="currentColor" strokeWidth="3.4" />],
]);

export const monogramArt = new Map<string, ReactElement>([
  ["block", <path d="M0 20h12v20H0z" fill={accent} />],
  ["caret", <path d="M27 26h7v2.5h-7z" fill={accent} />],
  ["basin", <g transform="translate(3 31) rotate(-21)" fill="none" stroke={accent}>
    {[.12, .19, .26].map(scale => <path key={scale} d={ridge} transform={`scale(${scale})`} strokeWidth={1 / scale} />)}
  </g>],
  ["pane", <path d="M0 32Q24 29 40 8v32H0z" fill={accent} />],
]);
