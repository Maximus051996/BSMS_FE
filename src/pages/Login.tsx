import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useAuth } from '../hooks/useAuth';
import { loginSchema, type LoginFormData } from '../utils/validation';
import { Eye, EyeOff } from 'lucide-react';
import Loader from '../components/Loader';
import '../styles/auth.css';

const Login: React.FC = () => {
  const navigate = useNavigate();
  const { login } = useAuth();
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showLoader, setShowLoader] = useState(false);
  const [loaderMessage, setLoaderMessage] = useState('Signing you in');
  const [showPassword, setShowPassword] = useState(false);
  const [keepSignedIn, setKeepSignedIn] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (data: LoginFormData) => {
    setError('');
    setIsLoading(true);
    setLoaderMessage('Signing you in');
    setShowLoader(true);

    try {
      await login(data.email, data.password);
      // Login succeeded - update message and navigate
      setLoaderMessage('Welcome back! Loading dashboard');
      setTimeout(() => {
        navigate('/categories');
      }, 1200);
    } catch (err) {
      // Login failed - hide loader, show error
      setShowLoader(false);
      setIsLoading(false);
      setError(err instanceof Error ? err.message : 'Login failed. Please try again.');
    }
  };

  // Render loader as a full-screen overlay when active
  if (showLoader) {
    return <Loader message={loaderMessage} />;
  }

  return (
    <div className="auth-container">
      {/* Dark overlay background */}
      <div className="auth-background"></div>

      <div className="auth-card">
        {/* Header - Logo */}
        <div className="auth-header">
          <div className="logo-container">
            <img src="/inventory-logo.png" alt="Stock & Billing Logo" className="app-logo" />
            <h2 className="app-brand-name">STOCK & BILLING SYSTEM</h2>
          </div>
        </div>

        {error && <div className="error-message">{error}</div>}

        <form onSubmit={handleSubmit(onSubmit)} className="auth-form">
          <div className="form-group">
            <label htmlFor="email">USERNAME</label>
            <div className="input-wrapper">
              <input
                id="email"
                type="text"
                placeholder="John Doe"
                {...register('email')}
                className={errors.email ? 'input-error' : ''}
              />
            </div>
            {errors.email && (
              <span className="error-text">{errors.email.message}</span>
            )}
          </div>

          <div className="form-group">
            <label htmlFor="password">PASSWORD</label>
            <div className="input-wrapper">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                placeholder="••••••••••"
                {...register('password')}
                className={errors.password ? 'input-error' : ''}
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword(!showPassword)}
                tabIndex={-1}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            {errors.password && (
              <span className="error-text">{errors.password.message}</span>
            )}
          </div>

          <div className="keep-signed-in">
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={keepSignedIn}
                onChange={(e) => setKeepSignedIn(e.target.checked)}
              />
              <span className="checkbox-custom"></span>
              <span className="checkbox-text">Keep me signed in</span>
            </label>
          </div>

          <button
            type="submit"
            className="btn-primary"
            disabled={isLoading}
          >
            {isLoading ? 'SIGNING IN...' : 'SIGN IN'}
          </button>
        </form>
      </div>
    </div>
  );
};

export default Login;
