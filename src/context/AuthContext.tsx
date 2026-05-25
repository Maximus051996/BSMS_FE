import React, { useState, useEffect } from 'react';
import {
  AuthContext,
  type AuthContextType,
  type User,
  type UserRole,
} from './AuthContextDef';
import { apiRequest, ApiError } from '../services/apiClient';

interface SeedUser {
  username: string;
  password: string;
  name: string;
  role: UserRole;
}

interface BackendLoginResponse {
  token: string;
  user: { username: string; name: string; role: UserRole };
}

/**
 * Read all VITE_USERN_* groups from the env. Supports up to 10 users
 * (one block per natural number) so adding a new staff member is just
 * another block in .env.
 */
function loadSeedUsers(): SeedUser[] {
  const env = import.meta.env as unknown as Record<string, string | undefined>;
  const users: SeedUser[] = [];
  for (let i = 1; i <= 10; i++) {
    const username = env[`VITE_USER${i}_USERNAME`];
    const password = env[`VITE_USER${i}_PASSWORD`];
    if (!username || !password) continue;
    const rawRole = (env[`VITE_USER${i}_ROLE`] || 'staff').toLowerCase();
    let role: UserRole;
    if (rawRole === 'superadmin') role = 'superadmin';
    else if (rawRole === 'admin') role = 'admin';
    else role = 'staff';
    const name =
      env[`VITE_USER${i}_NAME`] ||
      username.charAt(0).toUpperCase() + username.slice(1);
    users.push({
      username: username.trim(),
      password: password.trim(),
      name: name.trim(),
      role,
    });
  }
  return users;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<User | null>(null);
  // isInitializing - true only during initial app load while checking localStorage
  const [isInitializing, setIsInitializing] = useState(true);

  // Check if user is already logged in (from localStorage)
  useEffect(() => {
    const initializeAuth = () => {
      const savedUser = localStorage.getItem('bsms_user');
      if (savedUser) {
        try {
          const parsed = JSON.parse(savedUser) as User;
          // Migrate legacy sessions that didn't store a role.
          if (!parsed.role) parsed.role = 'admin';
          setUser(parsed);
        } catch {
          localStorage.removeItem('bsms_user');
        }
      }
      // Small delay so loader is briefly visible on first paint
      setTimeout(() => setIsInitializing(false), 600);
    };
    initializeAuth();
  }, []);

  const login = async (email: string, password: string) => {
    const username = email.trim();

    // 1) Try backend login first — this gives us a real JWT that the
    //    paginated endpoints (/api/bills, /api/stock) require.
    try {
      const res = await apiRequest<BackendLoginResponse>('/api/auth/login', {
        method: 'POST',
        json: { username, password },
        timeoutMs: 8000,
      });
      const userData: User = {
        id: `user_${res.user.username}`,
        email: res.user.username,
        name: res.user.name,
        role: res.user.role,
        token: res.token,
      };
      setUser(userData);
      localStorage.setItem('bsms_user', JSON.stringify(userData));
      return;
    } catch (err) {
      // If the backend explicitly rejected the credentials, surface that.
      if (err instanceof ApiError && err.status === 401) {
        throw new Error('Invalid username or password');
      }
      // For any other error (network down, server offline, timeout) fall
      // through to the local seed-based mock so the app still works in
      // pure-frontend dev. Pages that need the backend will simply error
      // out with a clear "network error" message.
      // eslint-disable-next-line no-console
      console.warn('Backend login unavailable, falling back to local seed:', err);
    }

    // 2) Local mock fallback (dev only, when backend is unreachable).
    await new Promise((resolve) => setTimeout(resolve, 400));

    const seed = loadSeedUsers();
    const match = seed.find(
      (u) =>
        u.username.toLowerCase() === username.toLowerCase() &&
        u.password === password
    );

    if (!match) {
      throw new Error('Invalid username or password');
    }

    const userData: User = {
      id: `user_${match.username}`,
      email: match.username,
      name: match.name,
      role: match.role,
      token: `token_${Date.now()}`,
    };

    setUser(userData);
    localStorage.setItem('bsms_user', JSON.stringify(userData));
  };

  const register = async (name: string, email: string, password: string) => {
    // Simulate API delay
    await new Promise((resolve) => setTimeout(resolve, 800));

    const seed = loadSeedUsers();
    const taken = seed.some(
      (u) => u.username.toLowerCase() === email.trim().toLowerCase()
    );
    if (taken) {
      throw new Error('Username already exists. Use login to access.');
    }

    if (!name || !email || password.length < 8) {
      throw new Error('Registration failed. Check all fields.');
    }

    // Self-registered users default to 'staff' so they can't bypass admin gating.
    const userData: User = {
      id: `user_${Math.random().toString(36).slice(2, 11)}`,
      email,
      name,
      role: 'staff',
      token: `token_${Date.now()}`,
    };

    setUser(userData);
    localStorage.setItem('bsms_user', JSON.stringify(userData));
  };

  const logout = () => {
    setUser(null);
    localStorage.removeItem('bsms_user');
  };

  const value: AuthContextType = {
    user,
    isAuthenticated: !!user,
    isLoading: isInitializing,
    isSuperAdmin: user?.role === 'superadmin',
    // Superadmin inherits all admin powers (everything admin can do, superadmin can do too)
    isAdmin: user?.role === 'admin' || user?.role === 'superadmin',
    isStaff: user?.role === 'staff',
    login,
    register,
    logout,
  };

  return (
    <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
  );
};
