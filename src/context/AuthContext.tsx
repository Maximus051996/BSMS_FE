import React, { useState, useEffect } from 'react';
import { AuthContext, type AuthContextType, type User } from './AuthContextDef';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Check if user is already logged in (from localStorage)
  useEffect(() => {
    const initializeAuth = () => {
      const savedUser = localStorage.getItem('bsms_user');
      if (savedUser) {
        try {
          setUser(JSON.parse(savedUser));
        } catch {
          localStorage.removeItem('bsms_user');
        }
      }
      setIsLoading(false);
    };
    initializeAuth();
  }, []);

  const login = async (email: string, password: string) => {
    setIsLoading(true);
    try {
      // Simulate API delay
      await new Promise(resolve => setTimeout(resolve, 800));
      
      // Validate against stored credentials
      const user1Username = import.meta.env.VITE_USER1_USERNAME;
      const user1Password = import.meta.env.VITE_USER1_PASSWORD;
      const user2Username = import.meta.env.VITE_USER2_USERNAME;
      const user2Password = import.meta.env.VITE_USER2_PASSWORD;

      let isValidUser = false;
      let userName = '';

      // Check if credentials match admin user
      if (email === user1Username && password === user1Password) {
        isValidUser = true;
        userName = 'Admin';
      }
      // Check if credentials match test user
      else if (email === user2Username && password === user2Password) {
        isValidUser = true;
        userName = 'Test User';
      }

      if (!isValidUser) {
        throw new Error('Invalid username or password');
      }

      const userData = {
        id: `user_${Math.random().toString(36).substr(2, 9)}`,
        email: email,
        name: userName,
        token: `token_${Date.now()}`,
      };

      setUser(userData);
      localStorage.setItem('bsms_user', JSON.stringify(userData));
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (name: string, email: string, password: string) => {
    setIsLoading(true);
    try {
      // Simulate API delay
      await new Promise(resolve => setTimeout(resolve, 800));
      
      // Get stored credentials from .env
      const user1Username = import.meta.env.VITE_USER1_USERNAME;
      const user1Password = import.meta.env.VITE_USER1_PASSWORD;
      const user2Username = import.meta.env.VITE_USER2_USERNAME;
      const user2Password = import.meta.env.VITE_USER2_PASSWORD;

      // Check if trying to register with predefined username
      if (email === user1Username || email === user2Username) {
        throw new Error('Username already exists. Use login to access.');
      }

      // Validate registration fields
      if (!name || !email || password.length < 8) {
        throw new Error('Registration failed. Check all fields.');
      }

      const userData = {
        id: `user_${Math.random().toString(36).substr(2, 9)}`,
        email: email,
        name: name,
        token: `token_${Date.now()}`,
      };

      setUser(userData);
      localStorage.setItem('bsms_user', JSON.stringify(userData));
    } finally {
      setIsLoading(false);
    }
  };

  const logout = () => {
    setUser(null);
    localStorage.removeItem('bsms_user');
  };

  const value: AuthContextType = {
    user,
    isAuthenticated: !!user,
    isLoading,
    login,
    register,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
