import { clearChatKey } from '../lib/chatCrypto'
import { createContext, useContext, useState, useEffect } from 'react'
import { authAPI, professionalAPI } from '../services/api'
import { connectSocket, disconnectSocket } from '../services/socket'
import { track, identify, clearIdentity } from '../lib/analytics'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('user')
    return saved ? JSON.parse(saved) : null
  })
  const [professional, setProfessional] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const token = localStorage.getItem('token')
    if (token) {
      connectSocket(token)
      fetchProfile()
    } else {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (user?.id) identify(user.id, professional ? 'professional' : 'user')
  }, [user?.id, professional])

  async function fetchProfile() {
    try {
      const res = await authAPI.getProfile()
      const userData = res.data.data
      setUser(userData)
      localStorage.setItem('user', JSON.stringify(userData))

      // Try to fetch professional profile
      try {
        const me = await professionalAPI.getMe()
        setProfessional(me.data.data)
      } catch {
        // Not a professional yet
      }
    } catch {
      logout()
    } finally {
      setLoading(false)
    }
  }

  async function login(email, password) {
    const res = await authAPI.login({ email, password, login_as: 'professional' })
    const { user: userData, token } = res.data.data
    localStorage.setItem('token', token)
    localStorage.setItem('user', JSON.stringify(userData))
    setUser(userData)
    connectSocket(token)
    track('login', { method: 'email' })

    try {
      const me = await professionalAPI.getMe()
      setProfessional(me.data.data)
    } catch {
      // Not yet registered as professional
    }

    return userData
  }

  async function register(data) {
    // Professional sign-up: no client wallet credit
    const res = await authAPI.register({ ...data, account_type: 'professional' })
    const { user: userData, token } = res.data.data
    localStorage.setItem('token', token)
    localStorage.setItem('user', JSON.stringify(userData))
    setUser(userData)
    connectSocket(token)
    track('sign_up', { method: 'email' })
    return userData
  }

  function logout() {
    if (localStorage.getItem('token')) track('logout')
    clearIdentity()
    clearChatKey()
    localStorage.removeItem('token')
    localStorage.removeItem('user')
    setUser(null)
    setProfessional(null)
    disconnectSocket()
  }

  return (
    <AuthContext.Provider value={{ user, professional, setProfessional, loading, login, register, logout, fetchProfile }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
