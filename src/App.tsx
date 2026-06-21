import type { ReactNode } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { useAuth } from "./hooks/useAuth";
import ProtectedRoute from "./components/ProtectedRoute";
import Navbar from "./components/Navbar";
import Sidebar from "./components/Sidebar";
import Loader from "./components/Loader";
import Login from "./pages/Login";
import Categories from "./pages/Categories";
import Products from "./pages/Products";
import StockHistory from "./pages/StockHistory";
import Billing from "./pages/Billing";
import Transactions from "./pages/Transactions";
import Reports from "./pages/Reports";
import AiAssistant from "./pages/AiAssistant";
import Dealers from "./pages/Dealers";
import Purchases from "./pages/Purchases";
import PurchaseForm from "./pages/PurchaseForm";
import CashFlow from "./pages/CashFlow";
import Customers from "./pages/Customers";
import "./App.css";
import "./styles/global.css";

/** Shared protected layout: Navbar + Sidebar + main content. No footer. */
const ProtectedLayout = ({ children }: { children: ReactNode }) => (
  <ProtectedRoute>
    <Navbar />
    <div className="layout-wrapper">
      <Sidebar />
      <main className="main-content">{children}</main>
    </div>
  </ProtectedRoute>
);

/** Wraps an admin-only route. Staff users get bounced to /billing. */
const AdminOnlyRoute = ({ children }: { children: ReactNode }) => {
  const { isAdmin } = useAuth();
  if (!isAdmin) return <Navigate to="/billing" replace />;
  return <>{children}</>;
};

/** Pick the correct landing page based on the current user's role. */
const RoleHome = () => {
  const { isAdmin, isAuthenticated } = useAuth();
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return <Navigate to={isAdmin ? "/reports" : "/billing"} replace />;
};

function AppContent() {
  const { isLoading } = useAuth();

  if (isLoading) {
    return <Loader message="Initializing application" />;
  }

  return (
    <Routes>
      {/* Auth */}
      <Route path="/login" element={<Login />} />

      {/* Protected — admin only (sales-value pages) */}
      <Route
        path="/reports"
        element={
          <ProtectedLayout>
            <AdminOnlyRoute>
              <Reports />
            </AdminOnlyRoute>
          </ProtectedLayout>
        }
      />
      <Route
        path="/ai-assistant"
        element={
          <ProtectedLayout>
            <AdminOnlyRoute>
              <AiAssistant />
            </AdminOnlyRoute>
          </ProtectedLayout>
        }
      />

      {/* Transactions: visible to all roles, but the page itself
          hides amount + cancel actions when the user is staff. */}
      <Route
        path="/transactions"
        element={
          <ProtectedLayout>
            <Transactions />
          </ProtectedLayout>
        }
      />

      {/* Protected — all roles */}
      <Route
        path="/categories"
        element={
          <ProtectedLayout>
            <Categories />
          </ProtectedLayout>
        }
      />
      <Route
        path="/products"
        element={
          <ProtectedLayout>
            <Products />
          </ProtectedLayout>
        }
      />
      <Route
        path="/stock"
        element={
          <ProtectedLayout>
            <StockHistory />
          </ProtectedLayout>
        }
      />
      <Route
        path="/dealers"
        element={
          <ProtectedLayout>
            <Dealers />
          </ProtectedLayout>
        }
      />
      <Route
        path="/purchases"
        element={
          <ProtectedLayout>
            <Purchases />
          </ProtectedLayout>
        }
      />
      <Route
        path="/purchases/new"
        element={
          <ProtectedLayout>
            <PurchaseForm />
          </ProtectedLayout>
        }
      />
      <Route
        path="/purchases/:id/edit"
        element={
          <ProtectedLayout>
            <PurchaseForm />
          </ProtectedLayout>
        }
      />
      <Route
        path="/billing"
        element={
          <ProtectedLayout>
            <Billing />
          </ProtectedLayout>
        }
      />
      <Route
        path="/cash-flow"
        element={
          <ProtectedLayout>
            <AdminOnlyRoute>
              <CashFlow />
            </AdminOnlyRoute>
          </ProtectedLayout>
        }
      />
      <Route
        path="/customers"
        element={
          <ProtectedLayout>
            <AdminOnlyRoute>
              <Customers />
            </AdminOnlyRoute>
          </ProtectedLayout>
        }
      />

      {/* Default landing — depends on role */}
      <Route path="/" element={<RoleHome />} />
      <Route path="*" element={<RoleHome />} />
    </Routes>
  );
}

function App() {
  return (
    <Router>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </Router>
  );
}

export default App;
