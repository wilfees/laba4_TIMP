import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { extractErrorMessage } from "../api/client";
import ErrorMessage from "../components/ErrorMessage";

export default function RegisterPage() {
  const { register } = useAuth();
  const [form, setForm] = useState({ email: "", username: "", password: "" });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function updateField(name, value) {
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      // Без выбора роли: backend всегда создаёт employee.
      await register(form);
      setSuccess(
        "Учётная запись создана. Вам назначена роль employee. Доступ к административным " +
          "разделам ограничен. Для внесения в справочник сотрудников и получения расширенных " +
          "прав обратитесь к администратору."
      );
    } catch (err) {
      setError(extractErrorMessage(err, "Не удалось зарегистрироваться"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1>Регистрация</h1>
        <p className="auth-subtitle">Создаётся учётная запись сотрудника (employee)</p>

        {success ? (
          <>
            <div className="success-message">{success}</div>
            <Link to="/login" className="btn btn-primary auth-cta">
              Перейти ко входу
            </Link>
          </>
        ) : (
        <form onSubmit={handleSubmit} className="form">
          <label className="form-field">
            <span>Email</span>
            <input
              type="email"
              value={form.email}
              onChange={(e) => updateField("email", e.target.value)}
              autoComplete="email"
              required
            />
          </label>
          <label className="form-field">
            <span>Логин</span>
            <input
              type="text"
              value={form.username}
              onChange={(e) => updateField("username", e.target.value)}
              minLength={3}
              autoComplete="username"
              required
            />
          </label>
          <label className="form-field">
            <span>Пароль</span>
            <input
              type="password"
              value={form.password}
              onChange={(e) => updateField("password", e.target.value)}
              minLength={6}
              autoComplete="new-password"
              required
            />
          </label>
          <ErrorMessage message={error} />
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? "Регистрация…" : "Зарегистрироваться"}
          </button>
        </form>
        )}

        {!success && (
          <p className="auth-switch">
            Уже есть аккаунт? <Link to="/login">Войти</Link>
          </p>
        )}
      </div>
    </div>
  );
}
