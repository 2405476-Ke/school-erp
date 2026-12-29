/**
 * Authentication Context & State Management
 *
 * Provides:
 * - AuthContext with isAuthenticated, user, login(), logout()
 * - useAuth hook for accessing auth state in components
 * - Automatic token refresh on app load
 * - Listeners for 401 unauthorized responses
 */

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { apiGet, apiPost } from '@/services/api';
import { tokenManager } from '@/services/api';
import type { User, LoginRequest, LoginResponse } from '@/types/api';

// ─── Type Definitions ───────────────────────────────────────────────────────

export interface AuthContextType {
  /**
   * Whether user is currently authenticated
   */
  isAuthenticated: boolean;

  /**
   * Loading state (checking auth on app load)
   */
  isLoading: boolean;

  /**
   * Current logged-in user
   */
  user: User | null;

  /**
   * Login with email and password
   * Stores token and user in localStorage
   */
  login: (email: string, password: string) => Promise<void>;

  /**
   * Logout and clear auth data
   */
  logout: () => Promise<void>;
}

interface BackendUser {
  id: string;
  school_id: string;
  username: string;
  email: string | null;
  phone_number: string | null;
  user_type: string;
  is_active: boolean;
  roles: { name: string }[];
  scopes: string[];
  created_at: string;
}

function mapBackendUser(user: BackendUser): User {
  const [first_name = user.username, ...last_nameParts] = user.username.trim().split(/\s+/);
  const role = user.roles.map((item) => item.name).filter(Boolean).join(', ') || user.user_type;

  return {
    id: user.id,
    email: user.email,
    first_name,
    last_name: last_nameParts.join(' '),
    phone_number: user.phone_number,
    role,
    user_type: user.user_type,
    school_id: user.school_id,
    created_at: user.created_at,
    is_active: user.is_active,
    scopes: user.scopes,
  };
}

// ─── Context Creation ───────────────────────────────────────────────────────

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// ─── Provider Component ─────────────────────────────────────────────────────

export interface AuthProviderProps {
  children: ReactNode;
}

/**
 * AuthProvider component - wrap your entire app with this
 *
 * Usage:
 *   <AuthProvider>
 *     <App />
 *   </AuthProvider>
 */
export function AuthProvider({ children }: AuthProviderProps) {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);

  // ─── Initialize auth on app load ───────────────────────────────────────

  useEffect(() => {
    let active = true;

    const handleUnauthorized = () => {
      tokenManager.clear();
      localStorage.removeItem('user');
      setUser(null);
      setIsAuthenticated(false);
    };

    const initializeAuth = async () => {
      const token = tokenManager.getToken();
      if (!token) {
        setIsLoading(false);
        return;
      }

      try {
        const backendUser = await apiGet<BackendUser>('/auth/me');
        if (!active) return;
        const currentUser = mapBackendUser(backendUser);
        localStorage.setItem('user', JSON.stringify(currentUser));
        setUser(currentUser);
        setIsAuthenticated(true);
      } catch (error) {
        console.error('Unable to verify the saved session with the API', error);
        if (active) {
          setUser(null);
          setIsAuthenticated(false);
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void initializeAuth();

    window.addEventListener('auth:logout', handleUnauthorized);

    return () => {
      active = false;
      window.removeEventListener('auth:logout', handleUnauthorized);
    };
  }, []);

  // ─── Login function ────────────────────────────────────────────────────

  const login = async (email: string, password: string) => {
    try {
      setIsLoading(true);

      const payload: LoginRequest = { email, password };
      const response = await apiPost<LoginResponse>('/auth/login', payload);
      const { access_token } = response;
      tokenManager.setToken(access_token);
      const backendUser = await apiGet<BackendUser>('/auth/me');
      const userData = mapBackendUser(backendUser);
      tokenManager.setSchoolId(userData.school_id);
      localStorage.setItem('user', JSON.stringify(userData));
      setUser(userData);
      setIsAuthenticated(true);
    } catch (error) {
      tokenManager.clear();
      localStorage.removeItem('user');
      setIsAuthenticated(false);
      setUser(null);
      throw error;
    } finally {
      setIsLoading(false);
    }
  };

  // ─── Logout function ───────────────────────────────────────────────────

  const handleLogout = () => {
    tokenManager.clear();
    localStorage.removeItem('user');
    setIsAuthenticated(false);
    setUser(null);
  };

  const logout = async () => {
    const request = apiPost('/auth/logout');
    handleLogout();
    await request;
  };

  const value: AuthContextType = {
    isAuthenticated,
    isLoading,
    user,
    login,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// ─── useAuth Hook ──────────────────────────────────────────────────────────

/**
 * Hook to access auth context in any component
 *
 * Usage:
 *   const { isAuthenticated, user, logout } = useAuth();
 */
export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);

  if (context === undefined) {
    throw new Error('useAuth must be used within AuthProvider');
  }

  return context;
}
