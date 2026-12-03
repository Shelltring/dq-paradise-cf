import { lazy, Suspense } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { Skeleton } from './components/ui/Skeleton';
import { AuthProvider, useAuth } from './lib/auth';
import { queryClient } from './lib/query';
import { ThemeProvider } from './lib/theme';
import LoginPage from './pages/LoginPage';

const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const BillsPage = lazy(() => import('./pages/BillsPage'));
const CategoriesPage = lazy(() => import('./pages/CategoriesPage'));
const StatsPage = lazy(() => import('./pages/StatsPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));

function AppContent() {
  const { user, loading } = useAuth();
  if (loading) return <div className="login-page"><Skeleton lines={4} /></div>;
  if (!user) return <LoginPage />;
  return (
    <AppShell>
      <Suspense fallback={<Skeleton lines={5} />}>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/bills" element={<BillsPage />} />
          <Route path="/categories" element={<CategoriesPage />} />
          <Route path="/stats" element={<StatsPage />} />
          <Route path="/profile" element={<ProfilePage />} />
        </Routes>
      </Suspense>
    </AppShell>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter>
            <AppContent />
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
