import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { AppLayout } from './components/AppLayout';
import { ForgotPasswordPage, LoginPage, ResetPasswordPage, SignupPage } from './pages/AuthPages';
import { HomePage } from './pages/HomePage';
import { ItemsFeedPage } from './pages/ItemsFeedPage';
import { ReportFoundPage } from './pages/ReportFoundPage';
import { ReportLostPage } from './pages/ReportLostPage';
import { FoundItemDetailPage } from './pages/FoundItemDetailPage';
import { LostItemDetailPage } from './pages/LostItemDetailPage';
import { MyReportsPage } from './pages/MyReportsPage';
import { MessagesPage } from './pages/MessagesPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { ProfilePage } from './pages/ProfilePage';
import { AdminPage } from './pages/AdminPage';

function RequireAuthRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="mx-auto max-w-4xl py-10 space-y-4">
        <div className="skeleton h-10 w-1/3" />
        <div className="skeleton h-64 w-full" />
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route element={<AppLayout />}>
                <Route path="/" element={<HomePage />} />
                <Route path="/found" element={<ItemsFeedPage mode="found" />} />
                <Route path="/lost" element={<ItemsFeedPage mode="lost" />} />
                <Route path="/found/:id" element={<FoundItemDetailPage />} />
                <Route path="/lost/:id" element={<LostItemDetailPage />} />

                <Route path="/login" element={<LoginPage />} />
                <Route path="/signup" element={<SignupPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />

                <Route
                  path="/report-found"
                  element={
                    <RequireAuthRoute>
                      <ReportFoundPage />
                    </RequireAuthRoute>
                  }
                />
                <Route
                  path="/found/:id/edit"
                  element={
                    <RequireAuthRoute>
                      <ReportFoundPage />
                    </RequireAuthRoute>
                  }
                />
                <Route
                  path="/report-lost"
                  element={
                    <RequireAuthRoute>
                      <ReportLostPage />
                    </RequireAuthRoute>
                  }
                />
                <Route
                  path="/lost/:id/edit"
                  element={
                    <RequireAuthRoute>
                      <ReportLostPage />
                    </RequireAuthRoute>
                  }
                />
                <Route
                  path="/my-reports"
                  element={
                    <RequireAuthRoute>
                      <MyReportsPage />
                    </RequireAuthRoute>
                  }
                />
                <Route
                  path="/messages"
                  element={
                    <RequireAuthRoute>
                      <MessagesPage />
                    </RequireAuthRoute>
                  }
                />
                <Route
                  path="/messages/:conversationId"
                  element={
                    <RequireAuthRoute>
                      <MessagesPage />
                    </RequireAuthRoute>
                  }
                />
                <Route
                  path="/notifications"
                  element={
                    <RequireAuthRoute>
                      <NotificationsPage />
                    </RequireAuthRoute>
                  }
                />
                <Route
                  path="/profile"
                  element={
                    <RequireAuthRoute>
                      <ProfilePage />
                    </RequireAuthRoute>
                  }
                />
                <Route
                  path="/admin"
                  element={
                    <RequireAuthRoute>
                      <AdminPage />
                    </RequireAuthRoute>
                  }
                />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

export default App;
