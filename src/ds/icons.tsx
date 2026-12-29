// Minimal line icons drawn for GeoPulse (24-unit grid, 1.6 stroke). currentColor so they follow text tokens.
const P = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
const I = ({ d, size = 18, label }: { d: string; size?: number; label?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden={label ? undefined : true} role={label ? "img" : undefined} aria-label={label}>
    <path d={d} {...P} />
  </svg>
);
export const Icon = {
  overview: (p: { size?: number }) => <I {...p} d="M4 13h4v7H4zM10 8h4v12h-4zM16 4h4v16h-4z" />,
  map: (p: { size?: number }) => <I {...p} d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14" />,
  analysis: (p: { size?: number }) => <I {...p} d="M4 19h16M6 15l4-5 3 3 5-7" />,
  investigations: (p: { size?: number }) => <I {...p} d="M6 3h9l3 3v15H6zM9 9h6M9 13h6M9 17h3" />,
  reports: (p: { size?: number }) => <I {...p} d="M7 3h10v18H7zM10 7h4M10 11h4M10 15h2" />,
  data: (p: { size?: number }) => <I {...p} d="M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3zM5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3" />,
  filter: (p: { size?: number }) => <I {...p} d="M4 6h16M7 12h10M10 18h4" />,
  layers: (p: { size?: number }) => <I {...p} d="m12 4 9 5-9 5-9-5 9-5zM3 14l9 5 9-5" />,
  search: (p: { size?: number }) => <I {...p} d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4" />,
  close: (p: { size?: number }) => <I {...p} d="M6 6l12 12M18 6 6 18" />,
  plus: (p: { size?: number }) => <I {...p} d="M12 5v14M5 12h14" />,
  minus: (p: { size?: number }) => <I {...p} d="M5 12h14" />,
  home: (p: { size?: number }) => <I {...p} d="M12 3 3 10h3v10h12V10h3z" />,
  community: (p: { size?: number }) => <I {...p} d="M4 5h16v11H9l-5 4zM8 9h8M8 12h5" />,
  phone: (p: { size?: number }) => <I {...p} d="M8 3h8v18H8zM11 18h2" />,
  walk: (p: { size?: number }) => <I {...p} d="M13 4.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM10 22l2-6.5 2.5 2.5V22M8 12.5l2-4.5 3 1 2 3.5 2.5 1M12 15.5 11 9" />,
  bike: (p: { size?: number }) => <I {...p} d="M5.5 18.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM18.5 18.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5.5 15l4-7h5l4 7M9.5 8 12 15h-6.5M14 5h2.5l2 10" />,
  car: (p: { size?: number }) => <I {...p} d="M5 17h14M5 17v2M19 17v2M4 17v-4l2-5h12l2 5v4M4 13h16M7.5 15h.01M16.5 15h.01" />,
  pin: (p: { size?: number }) => <I {...p} d="M12 21s-6-5.5-6-11a6 6 0 1 1 12 0c0 5.5-6 11-6 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" />,
  route: (p: { size?: number }) => <I {...p} d="M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 17h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6" />,
  star: (p: { size?: number }) => <I {...p} d="m12 4 2.4 5 5.4.6-4 3.7 1.1 5.4L12 16l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6z" />,
  locate: (p: { size?: number }) => <I {...p} d="M12 19a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM12 2v3M12 19v3M2 12h3M19 12h3" />,
  flag: (p: { size?: number }) => <I {...p} d="M5 21V4M5 4h11l-2 4 2 4H5" />,
  back: (p: { size?: number }) => <I {...p} d="M15 18 9 12l6-6" />,
  external: (p: { size?: number }) => <I {...p} d="M14 4h6v6M20 4 10 14M18 14v6H4V6h6" />,
  info: (p: { size?: number }) => <I {...p} d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v6M12 7.5v.5" />,
};
export function Logo() {
  // GeoPulse mark: a location ring with an ochre pulse
  return (
    <svg width="30" height="30" viewBox="0 0 32 32" role="img" aria-label="GeoPulse">
      <circle cx="16" cy="16" r="10.5" fill="none" stroke="#d0cec5" strokeWidth="1.6" />
      <path d="M5 16h6l2.5-5 4 10 2.5-5h7" fill="none" stroke="#c2812f" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
