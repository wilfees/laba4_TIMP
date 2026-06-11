import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext";
import ErrorMessage from "../components/ErrorMessage";

// Защита маршрута: проверяет авторизацию и (опционально) роль.
// admin имеет доступ ко всем страницам.
export default function ProtectedRoute({ allowedRoles, children }) {
  const { isAuthenticated, currentUser, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <div className="page-loading">Загрузка…</div>;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  const role = currentUser?.role;
  const roleAllowed =
    !allowedRoles || allowedRoles.length === 0 || role === "admin" || allowedRoles.includes(role);

  if (!roleAllowed) {
    return (
      <div className="forbidden">
        <h1>403</h1>
        <ErrorMessage message="Недостаточно прав для выполнения действия" />
      </div>
    );
  }

  return children;
}
