import geometry from "./generated/geometry.json";

// ZMK centers in hundredths of a key unit. Rotate the two halves about their inner edges.
export const physical = geometry.map(({ x, y, angle }) => {
  const right = x > 781;
  const dx = (right ? 1562 - x : x) - 640;
  const dy = y - 240;
  const tilt = (-11 * Math.PI) / 180;
  const left = 696 + dx * Math.cos(tilt) - dy * Math.sin(tilt);
  const top = 260 + dx * Math.sin(tilt) + dy * Math.cos(tilt);
  return {
    "--x": `${(100 * (right ? 1870 - left : left)) / 1870}%`,
    "--y": `${(100 * top) / 555}%`,
    "--angle": `${angle + (right ? 11 : -11)}deg`,
  };
});

export interface Placement {
  row: number;
  col: number;
}

// 13-column grid: six left keys, one spacer column, six right keys.
export function keyPlacement(index: number): Placement {
  if (index < 0 || index > 43) {
    throw new RangeError(`Key index ${index} is outside 0-43`);
  }
  if (index < 36) {
    const column = index % 12;
    return {
      row: Math.floor(index / 12) + 1,
      col: column < 6 ? column + 1 : column + 2,
    };
  }
  if (index <= 38) {
    return { row: 5, col: index - 32 };
  }
  if (index <= 41) {
    return { row: 5, col: index - 31 };
  }
  return { row: 4, col: index === 42 ? 6 : 8 };
}
