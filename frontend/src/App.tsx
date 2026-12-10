import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider } from './contexts/AppContext';
import { CommandLayout } from './layouts/CommandLayout';
import { LandingPage } from './pages/LandingPage';
import { OfflineCenterPage } from './pages/OfflineCenterPage';
import { ReportEmergencyPage } from './pages/ReportPages';
import { VoiceReportPage } from './pages/VoiceReportPage';
import { WhatsAppSimulatorPage } from './pages/WhatsAppSimulatorPage';
import { AssistantPage } from './pages/AssistantPage';
import { DisasterMapPage, LiveMonitoringPage } from './pages/MapAndMonitoringPages';
import {
  AdminCommandCentrePage,
  IncidentManagementPage,
  RescueTeamDashboardPage,
} from './pages/CommandAndRescuePages';
import { AgentActivityPage } from './pages/AgentActivityPage';
import { InventoryManagementPage, ReliefOrdersPage } from './pages/SupplyChainPages';
import { RoutePlanningPage, VehicleTrackingPage } from './pages/FleetAndRoutePages';
import { ShelterManagementPage, VolunteerManagementPage } from './pages/ShelterAndVolunteerPages';
import { CommunicationCentrePage, DisasterSimulationLabPage } from './pages/CommsAndSimulationPages';
import {
  AnalyticsPage,
  LoginPage,
  RegisterPage,
  SettingsPage,
} from './pages/AnalyticsAuthSettingsPages';

export const App: React.FC = () => {
  return (
    <AppProvider>
      <BrowserRouter>
        <CommandLayout>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/offline" element={<OfflineCenterPage />} />
            <Route path="/report" element={<ReportEmergencyPage sosMode={false} />} />
            <Route path="/sos" element={<ReportEmergencyPage sosMode={true} />} />
            <Route path="/assistant" element={<AssistantPage />} />
            <Route path="/map" element={<DisasterMapPage />} />
            <Route path="/monitoring" element={<LiveMonitoringPage />} />
            <Route path="/admin" element={<AdminCommandCentrePage />} />
            <Route path="/rescue" element={<RescueTeamDashboardPage />} />
            <Route path="/incidents" element={<IncidentManagementPage />} />
            <Route path="/agents" element={<AgentActivityPage />} />
            <Route path="/inventory" element={<InventoryManagementPage />} />
            <Route path="/relief-orders" element={<ReliefOrdersPage />} />
            <Route path="/vehicles" element={<VehicleTrackingPage />} />
            <Route path="/routes" element={<RoutePlanningPage />} />
            <Route path="/shelters" element={<ShelterManagementPage />} />
            <Route path="/volunteers" element={<VolunteerManagementPage />} />
            <Route path="/communications" element={<CommunicationCentrePage />} />
            <Route path="/whatsapp" element={<WhatsAppSimulatorPage />} />
            <Route path="/voice" element={<VoiceReportPage />} />
            <Route path="/simulation" element={<DisasterSimulationLabPage />} />
            <Route path="/analytics" element={<AnalyticsPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </CommandLayout>
      </BrowserRouter>
    </AppProvider>
  );
};

export default App;
