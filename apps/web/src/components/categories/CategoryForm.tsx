import { useLayoutEffect, useState, type FormEvent } from 'react';
import type { BillKind, Category, CategoryInput } from '@tuanzi/shared';
import { CATEGORY_COLOR_KEYS, CATEGORY_ICON_KEYS } from '@tuanzi/shared';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { SelectInput, TextInput } from '../ui/Field';

const colorNames: Record<string, string> = {
  sage: '鼠尾草',
  teal: '青绿',
  blue: '雾蓝',
  amber: '琥珀',
  terracotta: '陶土',
  plum: '梅紫',
  rose: '玫瑰',
  slate: '石板',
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
        <SelectInput
          label="颜色"
          value={colorKey}
          disabled={Boolean(category?.isSystem)}
          onChange={(event) => setColorKey(event.target.value as CategoryInput['colorKey'])}
        >
          {CATEGORY_COLOR_KEYS.map((key) => <option key={key} value={key}>{colorNames[key]}</option>)}
        </SelectInput>
        <SelectInput
          label="图标"
          value={iconKey}
          disabled={Boolean(category?.isSystem)}
          onChange={(event) => setIconKey(event.target.value as CategoryInput['iconKey'])}
        >
          {CATEGORY_ICON_KEYS.map((key) => <option key={key} value={key}>{key}</option>)}
        </SelectInput>
        <p className="field__hint">收支方向创建后不可修改。</p>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
      </form>
    </Dialog>
  );
}
