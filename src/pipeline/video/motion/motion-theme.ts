export const ink = "#132642";
export const paper = "#fff7e6";
export const white = "#fffef9";
export const gold = "#ffd044";
export const coral = "#ff7054";
export const mint = "#3bd2b4";
export const sky = "#60ceee";
export const blue = "#567ff6";
export const violet = "#b19bff";
export const shade = "url(#shade)";

export function phase(time: number, start = 0, end = 1) {
  return Math.max(0, Math.min(1, (time - start) / (end - start)));
}

export function ease(time: number, start = 0, end = 1) {
  const t = phase(time, start, end);
  return t * t * (3 - 2 * t);
}

export const repeat = (count: number, draw: (index: number) => string) =>
  Array.from({ length: count }, (_, i) => draw(i)).join("");

export const shape = (path: string, fill: string) => `<path d="${path}" fill="${fill}"/>`;

export const line = (path: string, stroke = ink, width = 3.5) =>
  `<path d="${path}" fill="none" stroke="${stroke}" stroke-width="${width}"/>`;

export const disc = (x: number, y: number, radius: number, fill: string) =>
  `<circle cx="${x}" cy="${y}" r="${radius}" fill="${fill}"/>`;

export const at = (x: number, y: number, content: string, scale = 1) =>
  `<g transform="translate(${x} ${y}) scale(${scale})">${content}</g>`;

export const turn = (degrees: number, content: string) =>
  `<g transform="rotate(${degrees})">${content}</g>`;

export const fade = (opacity: number, content: string) =>
  opacity > 0 ? `<g opacity="${opacity}">${content}</g>` : "";

export function frame(fill: string, content: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720" stroke-linecap="round" stroke-linejoin="round">
  <defs><pattern id="shade" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="2.5" cy="2.5" r="1" fill="${ink}"/></pattern></defs>
  <rect width="1280" height="720" fill="${fill}"/>${content}</svg>`;
}
