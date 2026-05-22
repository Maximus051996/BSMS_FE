import React from 'react';
import { Heart, Share2, Link2, Mail } from 'lucide-react';
import '../styles/footer.css';

const Footer: React.FC = () => {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="footer">
      <div className="footer-container">
        <div className="footer-content">
          <div className="footer-section">
            <h3>BSMS</h3>
            <p>Billing And Stock Management System</p>
            <p className="version">v1.0.0</p>
          </div>

          <div className="footer-section">
            <h4>Quick Links</h4>
            <ul>
              <li><a href="/">Home</a></li>
              <li><a href="/categories">Categories</a></li>
              <li><a href="/dashboard">Dashboard</a></li>
            </ul>
          </div>

          <div className="footer-section">
            <h4>Support</h4>
            <ul>
              <li><a href="/">Documentation</a></li>
              <li><a href="/">FAQ</a></li>
              <li><a href="/">Contact Us</a></li>
            </ul>
          </div>

          <div className="footer-section social">
            <h4>Follow Us</h4>
            <div className="social-links">
              <a href="/" className="social-link" aria-label="GitHub">
                <Share2 size={20} />
              </a>
              <a href="/" className="social-link" aria-label="LinkedIn">
                <Link2 size={20} />
              </a>
              <a href="/" className="social-link" aria-label="Email">
                <Mail size={20} />
              </a>
            </div>
          </div>
        </div>

        <div className="footer-divider"></div>

        <div className="footer-bottom">
          <p>
            &copy; {currentYear} BSMS. All rights reserved. Made with{' '}
            <Heart size={16} className="heart-icon" /> by the BSMS team.
          </p>
          <div className="footer-links">
            <a href="/">Privacy Policy</a>
            <a href="/">Terms of Service</a>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
