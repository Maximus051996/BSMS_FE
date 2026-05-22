import React, { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { Menu, X, LogOut, Home, List } from 'lucide-react';
import '../styles/navbar.css';

const Navbar: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuth();
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const isActive = (path: string) => location.pathname === path;

  const navItems = [
    { path: '/dashboard', label: 'Dashboard', icon: Home },
    { path: '/categories', label: 'Categories', icon: List },
  ];

  return (
    <nav className="navbar">
      <div className="navbar-container">
        <div className="navbar-brand">
          <div className="navbar-logo">
            <svg width="32" height="32" viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg">
              <circle cx="60" cy="60" r="56" stroke="#2D8CFF" strokeWidth="8" fill="#F4F8FF"/>
              <text x="50%" y="50%" textAnchor="middle" fill="#2D8CFF" fontSize="40" fontFamily="Arial, Helvetica, sans-serif" dy=".35em" fontWeight="bold">B</text>
              <text x="50%" y="75%" textAnchor="middle" fill="#2D8CFF" fontSize="22" fontFamily="Arial, Helvetica, sans-serif" dy=".35em" fontWeight="bold">SMS</text>
            </svg>
            <span className="logo-text">BSMS</span>
          </div>
        </div>

        <button
          className="mobile-toggle"
          onClick={() => setIsMenuOpen(!isMenuOpen)}
        >
          {isMenuOpen ? <X size={24} /> : <Menu size={24} />}
        </button>

        <div className={`navbar-menu ${isMenuOpen ? 'active' : ''}`}>
          <div className="navbar-nav">
            {navItems.map(({ path, label, icon: Icon }) => (
              <a
                key={path}
                href={path}
                className={`nav-link ${isActive(path) ? 'active' : ''}`}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(path);
                  setIsMenuOpen(false);
                }}
              >
                <Icon size={18} />
                <span>{label}</span>
              </a>
            ))}
          </div>

          <div className="navbar-user">
            <div className="user-info">
              <div className="user-avatar">
                {user?.name.charAt(0).toUpperCase()}
              </div>
              <div className="user-details">
                <p className="user-name">{user?.name}</p>
                <p className="user-email">{user?.email}</p>
              </div>
            </div>

            <button
              className="logout-btn"
              onClick={handleLogout}
            >
              <LogOut size={18} />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </div>
    </nav>
  );
};

export default Navbar;
