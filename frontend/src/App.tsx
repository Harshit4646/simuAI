import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { SystemProvider } from './context/SystemContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { ControlCenterLayout } from './layouts/ControlCenterLayout';
import { DashboardPage } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';
import { ProfilePage } from './pages/ProfilePage';
import { RegisterPage } from './pages/RegisterPage';
import { CitiesPage } from './pages/CitiesPage';
import { CityDetailPage } from './pages/CityDetailPage';
import { Map2DPage } from './pages/Map2DPage';
import { PlatformPage } from './pages/PlatformPage';

function ProtectedShell({ children, requiredPermission }: { children: React.ReactNode; requiredPermission?: string }) {
  return (
    <ProtectedRoute requiredPermission={requiredPermission}>
      <ControlCenterLayout>{children}</ControlCenterLayout>
    </ProtectedRoute>
  );
}

export function App() {
  return (
    <AuthProvider>
      <SystemProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />

            <Route
              path="/"
              element={
                <ProtectedShell>
                  <DashboardPage />
                </ProtectedShell>
              }
            />
            <Route
              path="/profile"
              element={
                <ProtectedShell>
                  <ProfilePage />
                </ProtectedShell>
              }
            />
            <Route
              path="/settings"
              element={
                <ProtectedShell>
                  <ProfilePage />
                </ProtectedShell>
              }
            />
            <Route
              path="/cities"
              element={
                <ProtectedShell>
                  <CitiesPage />
                </ProtectedShell>
              }
            />
            <Route
              path="/cities/:id"
              element={
                <ProtectedShell>
                  <CityDetailPage />
                </ProtectedShell>
              }
            />
            <Route
              path="/map-2d"
              element={
                <ProtectedShell>
                  <Map2DPage />
                </ProtectedShell>
              }
            />
            <Route
              path="/twin-3d"
              element={
                <ProtectedShell>
                  <PlatformPage module="3d" />
                </ProtectedShell>
              }
            />
            <Route
              path="/infrastructure"
              element={
                <ProtectedShell requiredPermission="cities:write">
                  <PlatformPage module="infrastructure" />
                </ProtectedShell>
              }
            />
            <Route
              path="/traffic"
              element={
                <ProtectedShell requiredPermission="simulations:run">
                  <PlatformPage module="traffic" />
                </ProtectedShell>
              }
            />
            <Route
              path="/energy"
              element={
                <ProtectedShell requiredPermission="simulations:run">
                  <PlatformPage module="energy" />
                </ProtectedShell>
              }
            />
            <Route
              path="/accessibility"
              element={
                <ProtectedShell requiredPermission="simulations:run">
                  <PlatformPage module="accessibility" />
                </ProtectedShell>
              }
            />
            <Route
              path="/scenarios"
              element={
                <ProtectedShell requiredPermission="scenarios:write">
                  <PlatformPage module="scenarios" />
                </ProtectedShell>
              }
            />
            <Route
              path="/ai-manager"
              element={
                <ProtectedShell requiredPermission="simulations:run">
                  <PlatformPage module="ai" />
                </ProtectedShell>
              }
            />
            <Route
              path="/reports"
              element={
                <ProtectedShell requiredPermission="reports:export">
                  <PlatformPage module="reports" />
                </ProtectedShell>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </SystemProvider>
    </AuthProvider>
  );
}

export default App;
