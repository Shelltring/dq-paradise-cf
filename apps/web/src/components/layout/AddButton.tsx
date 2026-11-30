import { NavLink } from 'react-router-dom';

export function AddButton() {
  return (
    <NavLink className="add-button" to="/bills?new=1" aria-label="记一笔">
      <span aria-hidden="true">＋</span>
    </NavLink>
  );
}
