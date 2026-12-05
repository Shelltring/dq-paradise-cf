import { useId, useState } from 'react';
import type { Category } from '@tuanzi/shared';
import { CategoryIcon } from '../categories/CategoryIcon';

interface CategoryPickerProps {
  label: string;
  value: string;
  categories: Category[];
  placeholder: string;
  allowEmpty?: boolean;
  onChange: (value: string) => void;
}

export function CategoryPicker({
  label,
  value,
  categories,
  placeholder,
  allowEmpty = false,
  onChange,
}: CategoryPickerProps) {
  const [open, setOpen] = useState(false);
  const labelId = useId();
  const selected = categories.find((category) => category.id === value) ?? null;

  const choose = (next: string) => {
    onChange(next);
    setOpen(false);
  };

  return (
    <div className="category-picker">
      <span className="field__label" id={labelId}>{label}</span>
      <button
        type="button"
        className="category-picker__trigger"
        aria-label={label}
        aria-labelledby={labelId}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        {selected ? <CategoryIcon iconKey={selected.iconKey} colorKey={selected.colorKey} /> : null}
        <span className="category-picker__value">{selected?.name ?? placeholder}</span>
        <span className="category-picker__arrow" aria-hidden="true">{open ? '⌃' : '⌄'}</span>
      </button>
      {open ? (
        <ul className="category-picker__list" role="listbox" aria-label={label}>
          {allowEmpty ? (
            <li role="option" aria-selected={!value}>
              <button type="button" onClick={() => choose('')}>全部类型</button>
            </li>
          ) : null}
          {categories.map((category) => (
            <li key={category.id} role="option" aria-selected={category.id === value}>
              <button type="button" onClick={() => choose(category.id)}>
                <CategoryIcon iconKey={category.iconKey} colorKey={category.colorKey} />
                <span>{category.name}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
