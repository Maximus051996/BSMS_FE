import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { LogOut, Menu, X, Eraser } from "lucide-react";
import "../styles/navbar.css";

/** localStorage keys the FE writes to. The data caches were removed —
 *  the BE is the single source of truth — but the bill counter still
 *  lives here because it's a sequence number, not data. */
const LOCAL_DATA_KEYS = [
  "bsms_bill_counter_v1",
];

const Navbar: React.FC = () => {
  const navigate = useNavigate();
  const { user, logout, isSuperAdmin } = useAuth();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [showUsername, setShowUsername] = useState(false);

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const handleClearLocal = () => {
    if (
      !window.confirm(
        "Clear all locally cached data (categories, products, bills, stock)?\n\nThis won't touch the backend or your login. Pages will reload from the server."
      )
    )
      return;
    for (const k of LOCAL_DATA_KEYS) {
      try {
        localStorage.removeItem(k);
      } catch {
        /* ignore */
      }
    }
    window.location.reload();
  };

  return (
    <nav className="navbar">
      <div className="navbar-container">
        {/* Left side - BSMS Brand */}
        <div
          className="navbar-brand"
          onClick={() => navigate("/categories")}
          role="button"
          tabIndex={0}
        >
          <svg
            width="34"
            height="34"
            viewBox="0 0 32 32"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="navbar-logo-svg"
          >
            <path
              d="M16 3L4 9.5V22.5L16 29L28 22.5V9.5L16 3Z"
              fill="url(#nav-logo-grad-bg)"
              stroke="#e8a830"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path
              d="M16 3V16L4 9.5"
              stroke="#e8a830"
              strokeWidth="1.5"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <path
              d="M16 16L28 9.5"
              stroke="#e8a830"
              strokeWidth="1.5"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <path
              d="M16 16V29"
              stroke="#e8a830"
              strokeWidth="1.5"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <path
              d="M9 7L16 10.5L23 7"
              stroke="#ffffff"
              strokeWidth="1.2"
              strokeLinecap="round"
              opacity="0.7"
            />
            <defs>
              <linearGradient
                id="nav-logo-grad-bg"
                x1="16"
                y1="3"
                x2="16"
                y2="29"
                gradientUnits="userSpaceOnUse"
              >
                <stop stopColor="#f0b840" stopOpacity="0.25" />
                <stop stopColor="#c08518" stopOpacity="0.85" />
              </linearGradient>
            </defs>
          </svg>
          <span className="navbar-brand-text">
            <span className="brand-letter brand-letter-b">B</span>
            <span className="navbar-brand-highlight">
              <span className="brand-letter brand-letter-s1">S</span>
              <span className="brand-letter brand-letter-m">M</span>
              <span className="brand-letter brand-letter-s2">S</span>
            </span>
          </span>
          <span className="navbar-brand-tagline">Billing &amp; Stock Management System</span>
        </div>

        {/* Center - Shop Branding */}
        <div className="navbar-shop">
          <img
            src="/maa-durga-logo.svg"
            alt="New Maa Durga Store"
            className="navbar-shop-logo"
          />
          <div className="navbar-shop-text">
            <span className="navbar-shop-prefix">New</span>
            <span className="navbar-shop-name">Maa Durga Stores</span>
            <span className="navbar-shop-tagline">Trust · Quality · Tradition</span>
          </div>
        </div>

        <button
          className="mobile-toggle"
          onClick={() => setIsMenuOpen(!isMenuOpen)}
        >
          {isMenuOpen ? <X size={24} /> : <Menu size={24} />}
        </button>

        {/* Right side - User section */}
        <div className={`navbar-menu ${isMenuOpen ? "active" : ""}`}>
          <div className="navbar-user">
            <div
              className="user-avatar-wrapper"
              onMouseEnter={() => setShowUsername(true)}
              onMouseLeave={() => setShowUsername(false)}
            >
              <div className="user-avatar">
                {user?.name.charAt(0).toUpperCase()}
              </div>
              {showUsername && (
                <div className="username-tooltip">{user?.name}</div>
              )}
            </div>

            <button
              className="logout-btn"
              onClick={handleLogout}
              title="Logout"
            >
              <LogOut size={18} />
            </button>
            {isSuperAdmin && (
              <button
                className="logout-btn navbar-clear-btn"
                onClick={handleClearLocal}
                title="Clear local cache (FE only)"
              >
                <Eraser size={18} />
              </button>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
};

export default Navbar;
