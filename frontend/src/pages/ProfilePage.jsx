import { useEffect, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { extractErrorMessage } from "../api/client";
import ErrorMessage from "../components/ErrorMessage";
import StatusBadge from "../components/StatusBadge";

export default function ProfilePage() {
  const { currentUser, loadCurrentUser, logout } = useAuth();
  const [error, setError] = useState("");

  // Обновляем данные текущего пользователя через /auth/me при открытии страницы.
  useEffect(() => {
    loadCurrentUser().catch((err) =>
      setError(extractErrorMessage(err, "Не удалось загрузить профиль"))
    );
  }, [loadCurrentUser]);

  return (
    <section className="page">
      <h1>Профиль</h1>
      <ErrorMessage message={error} />

      {currentUser ? (
        <div className="card profile-card">
          <dl className="profile-list">
            <dt>ID</dt>
            <dd>{currentUser.id}</dd>
            <dt>Логин</dt>
            <dd>{currentUser.username}</dd>
            <dt>Email</dt>
            <dd>{currentUser.email}</dd>
            <dt>Роль</dt>
            <dd><StatusBadge status={currentUser.role} /></dd>
            <dt>Статус</dt>
            <dd>{currentUser.is_active ? "Активен" : "Заблокирован"}</dd>
            <dt>Создан</dt>
            <dd>{new Date(currentUser.created_at).toLocaleString("ru-RU")}</dd>
          </dl>
          <p className="muted profile-note">
            Профиль используется для авторизации в системе. Справочные данные сотрудника, такие
            как отдел и должность, ведутся отдельно в разделе «Сотрудники» администратором.
          </p>

          {currentUser.role === "employee" && (
            <p className="muted profile-note">
              Ваша учётная запись имеет базовые права. Вы не можете самостоятельно выдавать
              ключи, изменять помещения или редактировать сотрудников.
            </p>
          )}

          <button type="button" className="btn btn-danger" onClick={logout}>
            Выйти из системы
          </button>
        </div>
      ) : (
        <p>Загрузка…</p>
      )}
    </section>
  );
}
