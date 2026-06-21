import React from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  List,
  Package,
  History,
  ReceiptText,
  BarChart3,
  Sparkles,
  Truck,
  ShoppingCart,
  Wallet,
  Users,
} from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import "../styles/sidebar.css";

const BillingIcon: React.FC<{ size?: number }> = ({ size = 22 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
  >
    {/* receipt shape with serrated bottom */}
    <path
      d="M5 3.5h14a1 1 0 0 1 1 1v15.5l-2.2-1.4a1 1 0 0 0-1.05 0L14.5 20l-2.25-1.4a1 1 0 0 0-1.05 0L8.95 20l-2.25-1.4a1 1 0 0 0-1.05 0L4 20V4.5a1 1 0 0 1 1-1Z"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinejoin="round"
      fill="none"
    />
    {/* receipt lines */}
    <path d="M7.5 8h6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    <path d="M7.5 11.5h9" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    <path d="M7.5 15h5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    {/* lightning bolt accent */}
    <path
      d="M16.7 11.2 14.4 14h2.1l-.6 2.6 2.4-3h-2l.4-2.4Z"
      fill="#f0b840"
      stroke="#c08518"
      strokeWidth="0.8"
      strokeLinejoin="round"
    />
  </svg>
);

const Sidebar: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAdmin } = useAuth();
  const isActive = (path: string) => location.pathname === path;

  return (
    <aside className="sidebar">
      <div className="sidebar-content">
        <div className="sidebar-section">
          {/* ── Insight modules at the top (admin only — they expose sales values) ── */}
          {isAdmin && (
            <button
              type="button"
              className={`sidebar-menu-item sidebar-reports-top ${
                isActive("/reports") ? "active" : ""
              }`}
              onClick={() => navigate("/reports")}
            >
              <div className="sidebar-item-content">
                <BarChart3 size={20} />
                <span>Reports & Analytics</span>
              </div>
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              className={`sidebar-menu-item sidebar-ai ${
                isActive("/ai-assistant") ? "active" : ""
              }`}
              onClick={() => navigate("/ai-assistant")}
            >
              <div className="sidebar-item-content">
                <Sparkles size={20} />
                <span>AI Assistant</span>
              </div>
            </button>
          )}

          {isAdmin && <div className="sidebar-divider" />}

          {/* ── Operational modules ── */}
          <button
            type="button"
            className={`sidebar-menu-item ${
              isActive("/categories") ? "active" : ""
            }`}
            onClick={() => navigate("/categories")}
          >
            <div className="sidebar-item-content">
              <List size={20} />
              <span>Categories</span>
            </div>
          </button>

          <button
            type="button"
            className={`sidebar-menu-item ${
              isActive("/products") ? "active" : ""
            }`}
            onClick={() => navigate("/products")}
          >
            <div className="sidebar-item-content">
              <Package size={20} />
              <span>Products</span>
            </div>
          </button>

          <button
            type="button"
            className={`sidebar-menu-item ${
              isActive("/stock") ? "active" : ""
            }`}
            onClick={() => navigate("/stock")}
          >
            <div className="sidebar-item-content">
              <History size={20} />
              <span>Stock History</span>
            </div>
          </button>

          <button
            type="button"
            className={`sidebar-menu-item ${
              isActive("/dealers") ? "active" : ""
            }`}
            onClick={() => navigate("/dealers")}
          >
            <div className="sidebar-item-content">
              <Truck size={20} />
              <span>Dealers</span>
            </div>
          </button>

          <button
            type="button"
            className={`sidebar-menu-item ${
              isActive("/purchases") || location.pathname.startsWith("/purchases/") ? "active" : ""
            }`}
            onClick={() => navigate("/purchases")}
          >
            <div className="sidebar-item-content">
              <ShoppingCart size={20} />
              <span>Purchases</span>
            </div>
          </button>

          <button
            type="button"
            className={`sidebar-menu-item sidebar-billing ${
              isActive("/billing") ? "active" : ""
            }`}
            onClick={() => navigate("/billing")}
          >
            <div className="sidebar-item-content">
              <BillingIcon size={22} />
              <span>Billing / POS</span>
            </div>
          </button>

          <button
            type="button"
            className={`sidebar-menu-item ${
              isActive("/transactions") ? "active" : ""
            }`}
            onClick={() => navigate("/transactions")}
          >
            <div className="sidebar-item-content">
              <ReceiptText size={20} />
              <span>Transactions</span>
            </div>
          </button>

          {isAdmin && (
            <button
              type="button"
              className={`sidebar-menu-item ${
                isActive("/cash-flow") ? "active" : ""
              }`}
              onClick={() => navigate("/cash-flow")}
            >
              <div className="sidebar-item-content">
                <Wallet size={20} />
                <span>Cash Flow</span>
              </div>
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              className={`sidebar-menu-item ${
                isActive("/customers") ? "active" : ""
              }`}
              onClick={() => navigate("/customers")}
            >
              <div className="sidebar-item-content">
                <Users size={20} />
                <span>Customers</span>
              </div>
            </button>
          )}
        </div>
      </div>
    </aside>
  );
};

export default Sidebar;
