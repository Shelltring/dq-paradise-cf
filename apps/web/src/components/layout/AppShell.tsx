import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { useOnlineStatus } from '../../lib/offline';
import { AddButton } from './AddButton';
import { BottomNav } from './BottomNav';
import { SideNav } from './SideNav';

export function AppShell({ children }: { children: ReactNode }) {
  const online = useOnlineStatus();
  return (
    <div className="app-frame">
      <SideNav />
      <div className="app-shell">
        <header className="app-header">
          <NavLink className="brand" to="/" aria-label="团子记账首页">
            <img className="brand__logo" src="/icons/onigiri.svg" alt="" />
            <span className="brand__name">团子记账</span>
          </NavLink>
          <div className="app-header__meta">
            {!online ? <span className="offline-badge">离线快照</span> : null}
            <span className="brand__tagline">把日子记成小小的团子</span>
          </div>
        </header>
        <main className="app-main">{children}</main>
      </div>
      <BottomNav />
      <AddButton />
    </div>
  );
}
