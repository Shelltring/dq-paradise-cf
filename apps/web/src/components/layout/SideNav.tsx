import { NavLink } from 'react-router-dom';
import { navigation } from './BottomNav';

export function SideNav() {
  return (
    <aside className="side-nav">
      <NavLink className="side-nav__brand" to="/">
        <img src="/icons/onigiri.svg" alt="" />
        <strong>团子记账</strong>
      </NavLink>
      <nav className="side-nav__links" aria-label="桌面导航">
        {navigation.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.to === '/'}>
            <span aria-hidden="true">{item.icon}</span>
            {item.label}
          </NavLink>
        ))}
      </nav>
      <p className="side-nav__note">把日子记成<br />小小的团子。</p>
    </aside>
  );
}
