import { NavLink } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import StatusBadge from "./StatusBadge";

// Описание разделов и того, какие роли их видят.
// admin видит всё (благодаря проверке role === "admin").
const NAV_ITEMS = [
  { to: "/dashboard", label: "Главная", roles: ["admin", "security", "employee"] },
  { to: "/rooms", label: "Помещения", roles: ["admin", "security"] },
  { to: "/employees", label: "Сотрудники", roles: ["admin", "security"] },
  { to: "/keys", label: "Ключи", roles: ["admin", "security"] },
  { to: "/transactions", label: "Транзакции", roles: ["admin", "security"] },
  { to: "/audit-log", label: "Журнал аудита", roles: ["admin"] },
  { to: "/profile", label: "Профиль", roles: ["admin", "security", "employee"] },
];

export default function Navbar() {
  const { currentUser, logout } = useAuth();
  const role = currentUser?.role;

  const visibleItems = NAV_ITEMS.filter(
    (item) => role === "admin" || item.roles.includes(role)
  );

  return (
    <header className="navbar">
      <div className="navbar-brand">🔑 Учёт ключей</div>
      <nav className="navbar-links">
        {visibleItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) => (isActive ? "nav-link active" : "nav-link")}
          >
            {item.label}
          </NavLink>
        ))}
      </nav>
      <div className="navbar-user">
        {currentUser && (
          <>
            <span className="navbar-username">{currentUser.username}</span>
            <StatusBadge status={currentUser.role} />
          </>
        )}
        <button type="button" className="btn btn-secondary" onClick={logout}>
          Выйти
        </button>
      </div>
    </header>
  );
}
