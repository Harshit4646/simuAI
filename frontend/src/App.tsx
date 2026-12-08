import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { SystemProvider } from './context/SystemContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { ControlCenterLayout } from './layouts/ControlCenterLayout';
import { DashboardPage } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';
import { ModuleStatusPage } from './pages/ModuleStatusPage';
import { ProfilePage } from './pages/ProfilePage';
import { RegisterPage } from './pages/RegisterPage';
import { CitiesPage } from './pages/CitiesPage';
import { CityDetailPage } from './pages/CityDetailPage';
import { Map2DPage } from './pages/Map2DPage';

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
                  <ModuleStatusPage
                    title="3D Digital Twin"
                    phase="Scheduled for Phase 9"
                    description="Inspect extruded city buildings, road corridors, infrastructure layers, and traffic flow in CesiumJS."
                  />
                </ProtectedShell>
              }
            />
            <Route
              path="/infrastructure"
              element={
                <ProtectedShell requiredPermission="cities:write">
                  <ModuleStatusPage
                    title="Infrastructure Management"
                    phase="Scheduled for Phase 4"
                    description="Manage roads, intersections, buildings, hospitals, schools, substations, and water assets with connectivity validation."
                  />
                </ProtectedShell>
              }
            />
            <Route
              path="/traffic"
              element={
                <ProtectedShell requiredPermission="simulations:run">
                  <ModuleStatusPage
                    title="Traffic Simulation Engine"
                    phase="Scheduled for Phase 5"
                    description="Run discrete-time NetworkX graph traffic simulations with signal timings, road closures, and congestion metrics."
                  />
                </ProtectedShell>
              }
            />
            <Route
              path="/energy"
              element={
                <ProtectedShell requiredPermission="simulations:run">
                  <ModuleStatusPage
                    title="Energy & Water Utilities"
                    phase="Scheduled for Phase 6"
                    description="Simulate electricity and water demand by building category, time of day, and substation/supply capacities."
                  />
                </ProtectedShell>
              }
            />
            <Route
              path="/accessibility"
              element={
                <ProtectedShell requiredPermission="simulations:run">
                  <ModuleStatusPage
                    title="Public Facility Accessibility"
                    phase="Scheduled for Phase 6"
                    description="Evaluate road-network shortest-path coverage to hospitals, schools, parks, and emergency facilities."
                  />
                </ProtectedShell>
              }
            />
            <Route
              path="/scenarios"
              element={
                <ProtectedShell requiredPermission="scenarios:write">
                  <ModuleStatusPage
                    title="What-If Scenario Manager"
                    phase="Scheduled for Phase 8"
                    description="Create isolated urban modifications, run baseline vs. modified simulations, and compare measurable outcomes."
                  />
                </ProtectedShell>
              }
            />
            <Route
              path="/ai-manager"
              element={
                <ProtectedShell requiredPermission="simulations:run">
                  <ModuleStatusPage
                    title="Multi-Agent AI City Manager"
                    phase="Scheduled for Phase 7"
                    description="Execute Traffic, Infrastructure, Energy, Accessibility, Optimization, and Coordinator agents on simulation results."
                  />
                </ProtectedShell>
              }
            />
            <Route
              path="/reports"
              element={
                <ProtectedShell requiredPermission="reports:export">
                  <ModuleStatusPage
                    title="Analytics & PDF Reports"
                    phase="Scheduled for Phase 10"
                    description="Generate and download comprehensive PDF city simulation reports and scenario comparisons."
                  />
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
