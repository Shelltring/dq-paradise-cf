import { NavLink } from 'react-router-dom';

export const navigation = [
  { to: '/', label: '概览', icon: '◡' },
  { to: '/bills', label: '账单', icon: '▤' },
  { to: '/stats', label: '统计', icon: '◔' },
  { to: '/profile', label: '我的', icon: '☺' },
];

export function BottomNav() {
  return (
    <nav className="bottom-nav" aria-label="主要导航">
      {navigation.map((item) => (
        <NavLink key={item.to} to={item.to} end={item.to === '/'}>
          <span className="bottom-nav__icon" aria-hidden="true">{item.icon}</span>
          <span>{item.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
