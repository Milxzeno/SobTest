import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from './contexts/ThemeContext';
import { LanguageProvider } from './contexts/LanguageContext';
import { ToastProvider } from './contexts/ToastContext';
import { AuthProvider } from './contexts/AuthContext';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { ProtectedRoute } from './components/auth/ProtectedRoute';

import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import MyForms from './pages/MyForms';
import FormBuilder from './pages/FormBuilder';
import FormPreview from './pages/FormPreview';
import ExamPage from './pages/ExamPage';
import StudentPortal from './pages/StudentPortal';
import Responses from './pages/Responses';
import Analytics from './pages/Analytics';
import SecurityCenter from './pages/SecurityCenter';
import Settings from './pages/Settings';

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <LanguageProvider>
          <ToastProvider>
            <AuthProvider>
              <BrowserRouter>
              <Routes>
                <Route path="/login" element={<Login />} />

                <Route
                  path="/dashboard"
                  element={
                    <ProtectedRoute allowedRoles={['teacher', 'admin']}>
                      <Dashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/forms"
                  element={
                    <ProtectedRoute allowedRoles={['teacher', 'admin']}>
                      <MyForms />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/forms/:formId/edit"
                  element={
                    <ProtectedRoute allowedRoles={['teacher', 'admin']}>
                      <FormBuilder />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/forms/:formId/preview"
                  element={
                    <ProtectedRoute allowedRoles={['teacher', 'admin']}>
                      <FormPreview />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/responses"
                  element={
                    <ProtectedRoute allowedRoles={['teacher', 'admin']}>
                      <Responses />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/analytics"
                  element={
                    <ProtectedRoute allowedRoles={['teacher', 'admin']}>
                      <Analytics />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/security"
                  element={
                    <ProtectedRoute allowedRoles={['teacher', 'admin']}>
                      <SecurityCenter />
                    </ProtectedRoute>
                  }
                />

                {/* Student & Respondent Exam Routes */}
                <Route
                  path="/join"
                  element={
                    <ProtectedRoute>
                      <StudentPortal />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/exam/:formId"
                  element={
                    <ProtectedRoute>
                      <ExamPage />
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/settings"
                  element={
                    <ProtectedRoute>
                      <Settings />
                    </ProtectedRoute>
                  }
                />

                <Route path="/" element={<Navigate to="/dashboard" replace />} />
                <Route path="*" element={<Navigate to="/dashboard" replace />} />
              </Routes>
            </BrowserRouter>
          </AuthProvider>
        </ToastProvider>
        </LanguageProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
