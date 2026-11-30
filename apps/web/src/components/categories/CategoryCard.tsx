import type { Category } from '@tuanzi/shared';
import { Button } from '../ui/Button';
import { CategoryIcon } from './CategoryIcon';

export function CategoryCard({ category, onEdit, onToggle, onDelete }: {
  category: Category;
  onEdit: (category: Category) => void;
  onToggle: (category: Category) => void;
  onDelete: (category: Category) => void;
}) {
  return (
    <article className="category-card" aria-label={category.name}>
      <CategoryIcon iconKey={category.iconKey} colorKey={category.colorKey} />
      <div className="category-card__main">
        <strong>{category.name}</strong>
        <small>
          {category.isSystem ? '系统类型' : `${category.billCount} 笔账单`}
          {!category.isActive ? <span className="status-pill">已停用</span> : null}
        </small>
      </div>
      {category.isSystem ? null : (
        <div className="category-card__actions">
          {!category.isSystem ? (
            <Button variant="ghost" type="button" onClick={() => onEdit(category)}>编辑</Button>
          ) : null}
          <Button variant="ghost" type="button" onClick={() => onToggle(category)}>
            {category.isActive ? '停用' : '启用'}
          </Button>
          <Button variant="ghost" type="button" onClick={() => onDelete(category)}>删除</Button>
        </div>
      )}
    </article>
  );
}
