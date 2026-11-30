import { Navigate, Route, Routes } from 'react-router-dom';
import AppShell from './components/layout/AppShell';
import ProtectedRoute from './routes/ProtectedRoute';
import LoginPage from './pages/LoginPage';
import SignupPage from './pages/SignupPage';
import OverviewPage from './pages/OverviewPage';
import CreatorsPage from './pages/CreatorsPage';
import CreatorDetailPage from './pages/CreatorDetailPage';
import MessagesPage from './pages/MessagesPage';
import TemplatesPage from './pages/TemplatesPage';
import SamplesPage from './pages/SamplesPage';
import SampleOrdersPage from './pages/SampleOrdersPage';
import AmazonPage from './pages/AmazonPage';
import SettingsPage from './pages/SettingsPage';
import NotFoundPage from './pages/NotFoundPage';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/app/overview" replace />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />

      <Route element={<ProtectedRoute />}>
        <Route path="/app" element={<AppShell />}>
          <Route index element={<Navigate to="overview" replace />} />
          <Route path="overview" element={<OverviewPage />} />
          <Route path="creators" element={<CreatorsPage />} />
          <Route path="creators/:id" element={<CreatorDetailPage />} />
          <Route path="messages" element={<MessagesPage />} />
          <Route path="templates" element={<TemplatesPage />} />
          <Route path="samples" element={<SamplesPage />} />
          <Route path="sample-orders" element={<SampleOrdersPage />} />
          <Route path="amazon" element={<AmazonPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
