// Gemini answers with positions on a 1000 x 1000 grid, whatever the real screen size.
export type Size = { width: number; height: number };
export type Point = { x: number; y: number };

export function gridToScreen(grid: Point, screen: Size): Point {
  const place = (value: number, length: number) => Math.min(length - 1, Math.max(0, Math.round((value / 1000) * length)));
  return { x: place(grid.x, screen.width), y: place(grid.y, screen.height) };
}
