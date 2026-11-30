const glyphs: Record<string, string> = {
  utensils: '食',
  home: '家',
  transport: '行',
  shopping: '购',
  gift: '礼',
  salary: '薪',
  coffee: '饮',
  more: '…',
};

export function CategoryIcon({ iconKey, colorKey }: { iconKey: string; colorKey: string }) {
  return (
    <span
      className="category-icon"
      aria-hidden="true"
      style={{
        color: `var(--color-${colorKey})`,
        background: `color-mix(in srgb, var(--color-${colorKey}) 14%, transparent)`,
      }}
    >
      {glyphs[iconKey] ?? '·'}
    </span>
  );
}
