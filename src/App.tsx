import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import type { UserRole } from '@/types/portal';
import { AppShell } from '@/components/layout/AppShell';
import { AdminAuditLogPage } from '@/pages/AdminAuditLogPage';
import { AdminHierarchyPage } from '@/pages/AdminHierarchyPage';
import { AdminLoginsPage } from '@/pages/AdminLoginsPage';
import { AdminManageDocumentsPage } from '@/pages/AdminManageDocumentsPage';
import { AdminRequestsPage } from '@/pages/AdminRequestsPage';
import { BrowseLevelPage } from '@/pages/BrowseLevelPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { GlobalSearchPage } from '@/pages/GlobalSearchPage';
import { HelpSupportPage } from '@/pages/HelpSupportPage';
import { HodNewRequestPage } from '@/pages/HodNewRequestPage';
import { HodRequestsPage } from '@/pages/HodRequestsPage';
import { LoginPage } from '@/pages/LoginPage';

function RoleRoute({
  allowed,
  children,
}: {
  allowed: UserRole[];
  children: React.ReactNode;
}) {
  const { user } = useAuth();
  if (!user || !allowed.includes(user.role)) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

function PortalRoutes() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F5F4F8] gap-3">
        <img src="/assets/optimim-logo.png" alt="Optimim Global" className="h-12 w-auto" />
        <p className="text-xs font-medium text-[#5D5394]">Loading Optimim Global Portal...</p>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/level/:level" element={<BrowseLevelPage />} />
        <Route path="/search" element={<GlobalSearchPage />} />
        <Route path="/help" element={<HelpSupportPage />} />

        {/* HOD-only routes (Employees NEVER see or access request pages) */}
        <Route
          path="/requests"
          element={
            <RoleRoute allowed={['hod']}>
              <HodRequestsPage />
            </RoleRoute>
          }
        />
        <Route
          path="/requests/new"
          element={
            <RoleRoute allowed={['hod']}>
              <HodNewRequestPage />
            </RoleRoute>
          }
        />

        {/* Admin-only routes */}
        <Route
          path="/admin/requests"
          element={
            <RoleRoute allowed={['admin']}>
              <AdminRequestsPage />
            </RoleRoute>
          }
        />
        <Route
          path="/admin/documents"
          element={
            <RoleRoute allowed={['admin']}>
              <AdminManageDocumentsPage />
            </RoleRoute>
          }
        />
        <Route
          path="/admin/hierarchy"
          element={
            <RoleRoute allowed={['admin']}>
              <AdminHierarchyPage />
            </RoleRoute>
          }
        />
        <Route
          path="/admin/logins"
          element={
            <RoleRoute allowed={['admin']}>
              <AdminLoginsPage />
            </RoleRoute>
          }
        />
        <Route
          path="/admin/audit-log"
          element={
            <RoleRoute allowed={['admin']}>
              <AdminAuditLogPage />
            </RoleRoute>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <PortalRoutes />
        <Toaster position="top-right" richColors />
      </AuthProvider>
    </BrowserRouter>
  );
}
