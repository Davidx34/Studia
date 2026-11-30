// Dibuja un sprite como SVG: bordes duros a cualquier tamaño. Es decoracion (oculto para lectores de pantalla): lo que significa va escrito al lado.
import type { Sprite } from './sprites';

export function PixelSprite({ sprite, size = 48, className }: { sprite: Sprite; size?: number; className?: string }) {
  const width = sprite.rows[0]?.length ?? 0;
  const height = sprite.rows.length;
  const rects: { x: number; y: number; w: number; fill: string }[] = [];
  sprite.rows.forEach((row, y) => {
    // Pixeles iguales seguidos se unen en un solo rectangulo.
    for (let x = 0; x < row.length; ) {
      const key = row[x];
      let end = x + 1;
      while (row[end] === key) end++;
      const fill = sprite.palette[key];
      if (fill) rects.push({ x, y, w: end - x, fill });
      x = end;
    }
  });
  return (
    <svg aria-hidden="true" focusable="false" width={size} height={Math.round((size * height) / width)} viewBox={`0 0 ${width} ${height}`} shapeRendering="crispEdges" className={className}>
      {rects.map((r) => (
        <rect key={`${r.x}-${r.y}`} x={r.x} y={r.y} width={r.w} height={1} fill={r.fill} />
      ))}
    </svg>
  );
}
