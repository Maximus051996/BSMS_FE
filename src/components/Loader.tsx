import React from 'react';
import '../styles/loader.css';

interface LoaderProps {
  message?: string;
}

const Loader: React.FC<LoaderProps> = ({ message = 'Loading...' }) => {
  return (
    <div className="loader-overlay">
      <div className="loader-container">
        {/* Animated Logo */}
        <div className="loader-logo">
          <svg
            width="80"
            height="80"
            viewBox="0 0 32 32"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="loader-logo-svg"
          >
            <path
              d="M16 3L4 9.5V22.5L16 29L28 22.5V9.5L16 3Z"
              fill="url(#loader-logo-grad-bg)"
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
                id="loader-logo-grad-bg"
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
          
          {/* Orbiting particles */}
          <div className="loader-orbit">
            <div className="loader-particle loader-particle-1"></div>
            <div className="loader-particle loader-particle-2"></div>
            <div className="loader-particle loader-particle-3"></div>
          </div>
        </div>

        {/* Brand Text */}
        <div className="loader-brand">
          <h2 className="loader-brand-text">
            B<span className="loader-brand-highlight">SMS</span>
          </h2>
          <p className="loader-brand-tagline">Billing &amp; Stock Management System</p>
        </div>

        {/* Loading Bar */}
        <div className="loader-bar-container">
          <div className="loader-bar">
            <div className="loader-bar-fill"></div>
          </div>
        </div>

        {/* Message */}
        <p className="loader-message">{message}</p>
      </div>
    </div>
  );
};

export default Loader;
