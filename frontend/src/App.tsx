import React, { useCallback, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, getHomePathForRole, useAuth } from './auth/AuthContext';
import { I18nProvider } from './i18n/I18nContext';
import { useRealtime } from './api/useRealtime';
import { Navbar } from './components/Navbar';
import { LoadingState } from './components/ui';
import { LoginPage } from './pages/LoginPage';
import { CitizenPortal } from './portals/citizen/CitizenPortal';
import { CommandPortal } from './portals/command/CommandPortal';
import { FieldPortal } from './portals/field/FieldPortal';
import type { UserRole } from './types/aura';

function RoleRoute({
  allowedRoles,
  children,
}: {
  allowedRoles: UserRole[];
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <LoadingState label="Verifying AURA session..." />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.role !== 'ADMIN' && !allowedRoles.includes(user.role)) {
    return <Navigate to={getHomePathForRole(user.role)} replace />;
  }

  return <>{children}</>;
}

function AppShell() {
  const { user, loading } = useAuth();
  const [realtimeTick, setRealtimeTick] = useState(0);

  const handleRealtimeEvent = useCallback(() => {
    setRealtimeTick((t) => t + 1);
  }, []);

  const { connected } = useRealtime(handleRealtimeEvent, Boolean(user));

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <LoadingState label="Initializing AURA..." />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <Navbar wsConnected={connected} />
      <Routes>
        <Route
          path="/login"
          element={user ? <Navigate to={getHomePathForRole(user.role)} replace /> : <LoginPage />}
        />
        <Route
          path="/citizen"
          element={
            <RoleRoute allowedRoles={['CITIZEN']}>
              <CitizenPortal realtimeTick={realtimeTick} />
            </RoleRoute>
          }
        />
        <Route
          path="/command"
          element={
            <RoleRoute allowedRoles={['OPERATOR', 'DISPATCHER']}>
              <CommandPortal realtimeTick={realtimeTick} />
            </RoleRoute>
          }
        />
        <Route
          path="/field"
          element={
            <RoleRoute allowedRoles={['FIELD_RESPONDER']}>
              <FieldPortal realtimeTick={realtimeTick} />
            </RoleRoute>
          }
        />
        <Route
          path="*"
          element={<Navigate to={user ? getHomePathForRole(user.role) : '/login'} replace />}
        />
      </Routes>
    </div>
  );
}

export default function App() {
  return (
    <I18nProvider>
      <BrowserRouter>
        <AuthProvider>
          <AppShell />
        </AuthProvider>
      </BrowserRouter>
    </I18nProvider>
  );
}
