import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  fetchMeApi,
  loginApi,
  logoutApi,
  registerApi,
  TOKEN_STORAGE_KEY,
} from '../services/api';
import type { UserProfile } from '../types/auth';

interface AuthContextValue {
  user: UserProfile | null;
  permissions: string[];
  token: string | null;
  initializing: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  register: (input: {
    email: string;
    username: string;
    password: string;
    fullName: string;
    role?: 'city_planner' | 'analyst' | 'viewer';
    organization?: string;
    jobTitle?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  hasPermission: (permission: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_STORAGE_KEY));
  const [initializing, setInitializing] = useState<boolean>(true);

  const clearSession = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setUser(null);
    setPermissions([]);
  }, []);

  const refreshProfile = useCallback(async () => {
    const stored = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!stored) {
      clearSession();
      return;
    }
    try {
      const me = await fetchMeApi();
      setUser(me.user);
      setPermissions(me.permissions);
      setToken(stored);
    } catch {
      clearSession();
    }
  }, [clearSession]);

  useEffect(() => {
    void (async () => {
      await refreshProfile();
      setInitializing(false);
    })();
  }, [refreshProfile]);

  const login = useCallback(async (identifier: string, password: string) => {
    const res = await loginApi({ identifier, password });
    localStorage.setItem(TOKEN_STORAGE_KEY, res.token);
    setToken(res.token);
    setUser(res.user);
    setPermissions(res.permissions);
  }, []);

  const register = useCallback(
    async (input: {
      email: string;
      username: string;
      password: string;
      fullName: string;
      role?: 'city_planner' | 'analyst' | 'viewer';
      organization?: string;
      jobTitle?: string;
    }) => {
      const res = await registerApi(input);
      localStorage.setItem(TOKEN_STORAGE_KEY, res.token);
      setToken(res.token);
      setUser(res.user);
      setPermissions(res.permissions);
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      if (localStorage.getItem(TOKEN_STORAGE_KEY)) {
        await logoutApi();
      }
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const hasPermission = useCallback(
    (permission: string) => permissions.includes(permission),
    [permissions]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        permissions,
        token,
        initializing,
        login,
        register,
        logout,
        refreshProfile,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
