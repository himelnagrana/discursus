import type { ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router";
import { useAuth } from "./auth";
import { Layout } from "./components/Layout";
import { AuthCallbackPage, LoginPage, RegisterPage } from "./pages/AuthPages";
import { ConversationDetailPage } from "./pages/ConversationDetailPage";
import { ConversationsPage } from "./pages/ConversationsPage";
import { ImportPage } from "./pages/ImportPage";
import { NewConversationPage } from "./pages/NewConversationPage";
import { ParticipantsPage } from "./pages/ParticipantsPage";
import { QuestionsPage } from "./pages/QuestionsPage";
import { SettingsPage } from "./pages/SettingsPage";

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="p-8 text-sm text-slate-500">Loading...</div>;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/auth/callback" element={<AuthCallbackPage />} />

      <Route
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route index element={<ConversationsPage />} />
        <Route path="conversations/new" element={<NewConversationPage />} />
        <Route path="conversations/import" element={<ImportPage />} />
        <Route path="conversations/:id" element={<ConversationDetailPage />} />
        <Route path="participants" element={<ParticipantsPage />} />
        <Route path="questions" element={<QuestionsPage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
