import { useLayoutEffect, useState, type FormEvent } from 'react';
import type { BillKind, Category, CategoryInput } from '@tuanzi/shared';
import { CATEGORY_COLOR_KEYS, CATEGORY_ICON_KEYS } from '@tuanzi/shared';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { TextInput } from '../ui/Field';
import { CategoryIcon } from './CategoryIcon';

const colorNames: Record<string, string> = {
  sage: '鼠尾草',
  teal: '嫩绿',
  mint: '薄荷',
  blue: '雾蓝',
  ocean: '海蓝',
  violet: '紫罗兰',
  amber: '琥珀',
  sand: '沙金',
  terracotta: '陶土',
  plum: '梅紫',
  rose: '玫瑰',
  slate: '石板',
  yellow: '暖黄',
  orange: '橘橙',
  red: '大红',
  lime: '青柠',
  cyan: '湖青',
  cocoa: '可可',
};

const iconNames: Record<string, string> = {
  utensils: '餐饮',
  home: '居家',
  transport: '交通',
  shopping: '购物',
  gift: '礼物',
  salary: '工资',
  coffee: '咖啡',
  heart: '心形',
  book: '阅读',
  medical: '医疗',
  phone: '通讯',
  pet: '宠物',
  travel: '旅行',
  sport: '运动',
  cosmetics: '美妆',
  clothes: '服饰',
  vip: 'VIP',
  more: '更多',
};

export function CategoryForm({ open, kind, category, busy, error, onClose, onSave }: {
  open: boolean;
  kind: BillKind;
  category: Category | null;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (input: CategoryInput) => void;
}) {
  const [name, setName] = useState('');
  const [colorKey, setColorKey] = useState<CategoryInput['colorKey']>('sage');
  const [iconKey, setIconKey] = useState<CategoryInput['iconKey']>('more');

  useLayoutEffect(() => {
    if (!open) return;
    setName(category?.name ?? '');
    setColorKey((category?.colorKey as CategoryInput['colorKey']) ?? (kind === 'income' ? 'teal' : 'sage'));
    setIconKey((category?.iconKey as CategoryInput['iconKey']) ?? 'more');
  }, [open, category, kind]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    onSave({ kind, name: name.trim(), colorKey, iconKey });
  };

  return (
    <Dialog
      open={open}
      title={category ? '编辑类型' : '新增类型'}
      onClose={onClose}
      footer={(
        <>
          <Button type="button" variant="ghost" onClick={onClose}>取消</Button>
          <Button type="submit" form="category-form" disabled={busy}>
            {busy ? '正在保存…' : '保存类型'}
          </Button>
        </>
      )}
    >
      <form id="category-form" className="bill-form" onSubmit={submit}>
        <TextInput
          label="类型名称"
          value={name}
          maxLength={32}
          autoFocus
          onChange={(event) => setName(event.target.value)}
        />

        <fieldset className="option-picker" disabled={Boolean(category?.isSystem)}>
          <legend>颜色</legend>
          <div className="option-grid">
            {CATEGORY_COLOR_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                className="color-option"
                aria-label={`颜色：${colorNames[key] ?? key}`}
                aria-pressed={colorKey === key}
                onClick={() => setColorKey(key)}
              >
                <span
                  className="color-option__swatch"
                  style={{ background: `var(--color-${key})` }}
                  aria-hidden="true"
                />
                <small>{colorNames[key] ?? key}</small>
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="option-picker" disabled={Boolean(category?.isSystem)}>
          <legend>图标</legend>
          <div className="option-grid">
            {CATEGORY_ICON_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                className="icon-option"
                aria-label={`图标：${iconNames[key] ?? key}`}
                aria-pressed={iconKey === key}
                onClick={() => setIconKey(key)}
              >
                <CategoryIcon iconKey={key} colorKey={colorKey} />
                <small>{iconNames[key] ?? key}</small>
              </button>
            ))}
          </div>
        </fieldset>

        <p className="field__hint">收支方向创建后不可修改。</p>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
      </form>
    </Dialog>
  );
}
