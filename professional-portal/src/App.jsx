import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { AuthProvider, useAuth } from './context/AuthContext'
import AppLayout from './components/layout/AppLayout'
import RegisterPage from './pages/auth/RegisterPage'
import PendingApprovalPage from './pages/PendingApprovalPage'
import DashboardPage from './pages/dashboard/DashboardPage'
import ProfilePage from './pages/profile/ProfilePage'
import SetupProfilePage from './pages/profile/SetupProfilePage'
import LivePage from './pages/live/LivePage'
import BroadcastPage from './pages/live/BroadcastPage'
import WalletPage from './pages/wallet/WalletPage'
import WithdrawalPage from './pages/wallet/WithdrawalPage'
import ChatPage from './pages/chat/ChatPage'
import SessionsPage from './pages/sessions/SessionsPage'
import CommunityPage from './pages/community/CommunityPage'
import LandingPage from './pages/LandingPage'
import AboutPage from './pages/AboutPage'
import ContactPage from './pages/ContactPage'
import { goToLogin } from './lib/site'

function Spinner() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="w-10 h-10 border-2 border-brand border-t-transparent rounded-full animate-spin" />
    </div>
  )
}

/** Signing in happens on the website, in its login window on the Professional tab. */
function ToWebsiteLogin() {
  goToLogin()
  return <Spinner />
}

function ProtectedRoute({ children }) {
  const { user, professional, loading } = useAuth()
  if (loading) return <Spinner />
  if (!user) return <ToWebsiteLogin />
  if (professional && professional.status !== 'approved') return <Navigate to="/pending" replace />
  return children
}

// Signed-in professionals go straight to their dashboard; everyone else sees
// the "join as a professional" page (linked from the website's login window).
function Home() {
  const { user, loading } = useAuth()
  if (loading) return <Spinner />
  return user ? <Navigate to="/dashboard" replace /> : <LandingPage />
}

// /login: signing in happens in the website's login window, Professional tab.
function Login() {
  const { user, loading } = useAuth()
  if (loading) return <Spinner />
  return user ? <Navigate to="/dashboard" replace /> : <ToWebsiteLogin />
}

function PublicRoute({ children }) {
  const { user, loading } = useAuth()
  if (loading) return null
  return user ? <Navigate to="/dashboard" replace /> : children
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/about" element={<AboutPage />} />
      <Route path="/contact" element={<ContactPage />} />

      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<PublicRoute><RegisterPage /></PublicRoute>} />
      <Route path="/pending" element={<PendingApprovalPage />} />

      <Route path="/live/broadcast/:id" element={<ProtectedRoute><BroadcastPage /></ProtectedRoute>} />

      <Route element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/setup-profile" element={<SetupProfilePage />} />
        <Route path="/live" element={<LivePage />} />
        <Route path="/wallet" element={<WalletPage />} />
        <Route path="/withdrawal" element={<WithdrawalPage />} />
        <Route path="/chat" element={<ChatPage />} />
        <Route path="/sessions" element={<SessionsPage />} />
        <Route path="/community" element={<CommunityPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter basename="/professional-portal">
      <AuthProvider>
        <AppRoutes />
        <Toaster
          position="top-right"
          toastOptions={{
            style: {
              background: 'rgb(var(--color-card))',
              color: 'rgb(var(--color-text-primary))',
              border: '1px solid rgb(var(--color-border))',
              borderRadius: '12px',
            },
            success: { iconTheme: { primary: '#43A047', secondary: '#fff' } },
            error: { iconTheme: { primary: '#E53935', secondary: '#fff' } },
          }}
        />
      </AuthProvider>
    </BrowserRouter>
  )
}
