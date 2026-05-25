import { createContext } from 'react';

export type UserRole = 'superadmin' | 'admin' | 'staff';

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  token: string;
}

export interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  /** True when current user has the 'superadmin' role. Only superadmins can hard-delete. */
  isSuperAdmin: boolean;
  /** True when current user has 'admin' OR 'superadmin' role (superadmin inherits all admin powers). */
  isAdmin: boolean;
  /** True when current user has the 'staff' role. */
  isStaff: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => void;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);
