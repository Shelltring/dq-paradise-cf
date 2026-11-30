import type { Category } from '@tuanzi/shared';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';

export function DeleteCategoryDialog({ category, busy, onClose, onConfirm }: {
  category: Category | null;
  busy: boolean;
  onClose: () => void;
  onConfirm: (category: Category) => void;
}) {
  if (!category) return null;
  return (
    <Dialog
      open
      title="删除类型"
      onClose={onClose}
      footer={(
        <>
          <Button variant="ghost" type="button" onClick={onClose}>取消</Button>
          <Button variant="danger" type="button" disabled={busy} onClick={() => onConfirm(category)}>
            {busy ? '正在删除…' : '确认删除'}
          </Button>
        </>
      )}
    >
      <p>
        {category.name} 正在被 {category.billCount} 笔账单使用。
        删除后，这些账单会归入同方向的「其他」。
      </p>
    </Dialog>
  );
}
