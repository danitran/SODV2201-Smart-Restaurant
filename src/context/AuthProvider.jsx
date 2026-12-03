import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AuthContext } from './AuthContext.js'
import * as authService from '../services/authService.js'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [ready, setReady] = useState(false)
  const channelRef = useRef(null)

  const refreshUser = useCallback(async () => {
    try {
      setUser(await authService.fetchCurrentUser())
    } catch {
      setUser(null)
    } finally {
      setReady(true)
    }
  }, [])

  useEffect(() => {
    let active = true
    authService
      .fetchCurrentUser()
      .then((current) => active && setUser(current))
      .catch(() => active && setUser(null))
      .finally(() => active && setReady(true))
    return () => {
      active = false
    }
  }, [])

  // Every tab shares the session cookie, so the others check again when this one signs in or out.
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined
    const channel = new BroadcastChannel('basil-brick-auth')
    channel.onmessage = refreshUser
    channelRef.current = channel
    return () => channel.close()
  }, [refreshUser])

  const announce = () => channelRef.current?.postMessage('changed')

  const login = useCallback(async (email, password) => {
    const signedIn = await authService.login(email, password)
    setUser(signedIn)
    announce()
    return signedIn
  }, [])

  const register = useCallback(async (form) => {
    const created = await authService.register(form)
    setUser(created)
    announce()
    return created
  }, [])

  const logout = useCallback(async () => {
    await authService.logout()
    setUser(null)
    announce()
  }, [])

  const saveProfile = useCallback(async (changes) => {
    const updated = await authService.updateProfile(changes)
    setUser(updated)
    return updated
  }, [])

  const deleteAccount = useCallback(async (password) => {
    await authService.deleteAccount(password)
    setUser(null)
    announce()
  }, [])

  const value = useMemo(
    () => ({
      user,
      ready,
      isAdmin: user?.role === 'admin',
      login,
      register,
      logout,
      saveProfile,
      deleteAccount,
      refreshUser,
    }),
    [user, ready, login, register, logout, saveProfile, deleteAccount, refreshUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
