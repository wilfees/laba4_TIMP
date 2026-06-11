import { useCallback, useEffect, useMemo, useState } from "react";
import apiClient, { extractErrorMessage } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import ErrorMessage from "../components/ErrorMessage";

const PAGE_SIZE = 50;

// Пустая форма нового сотрудника.
const EMPTY_FORM = {
  full_name: "",
  position: "",
  department: "",
  phone: "",
  email: "",
  is_active: true,
};

export default function EmployeesPage() {
  const { currentUser } = useAuth();
  const canManage = currentUser?.role === "admin"; // CRUD доступен только admin

  const [employees, setEmployees] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0); // 0-based; skip = page * PAGE_SIZE

  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Состояние формы создания/редактирования.
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null); // null => режим создания
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const isEditing = editingId !== null;

  // Загрузка списка сотрудников из backend (только skip/limit + search).
  const loadEmployees = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = { skip: page * PAGE_SIZE, limit: PAGE_SIZE };
      if (appliedSearch.trim()) {
        params.search = appliedSearch.trim();
      }
      const { data } = await apiClient.get("/employees", { params });
      setEmployees(data.items || []);
      setTotal(data.total || 0);
    } catch (err) {
      setError(extractErrorMessage(err, "Не удалось загрузить список сотрудников"));
      setEmployees([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [page, appliedSearch]);

  useEffect(() => {
    loadEmployees();
  }, [loadEmployees]);

  // Дебаунс строки поиска: применяем через 400 мс после остановки ввода.
  useEffect(() => {
    const handle = setTimeout(() => {
      setAppliedSearch(search);
      setPage(0);
    }, 400);
    return () => clearTimeout(handle);
  }, [search]);

  function updateField(name, value) {
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  function resetForm() {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setFormError("");
  }

  // Заполнение формы данными выбранного сотрудника для редактирования.
  function startEdit(employee) {
    setEditingId(employee.id);
    setFormError("");
    setForm({
      full_name: employee.full_name || "",
      position: employee.position || "",
      department: employee.department || "",
      phone: employee.phone || "",
      email: employee.email || "",
      is_active: Boolean(employee.is_active),
    });
    // Прокрутка к форме на узких экранах.
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError("");

    if (!form.full_name.trim() || !form.position.trim() || !form.department.trim()) {
      setFormError("Поля «ФИО», «Должность» и «Отдел» обязательны.");
      return;
    }

    // Пустые phone/email отправляем как null (backend допускает отсутствие).
    const payload = {
      full_name: form.full_name.trim(),
      position: form.position.trim(),
      department: form.department.trim(),
      phone: form.phone.trim() ? form.phone.trim() : null,
      email: form.email.trim() ? form.email.trim() : null,
      is_active: form.is_active,
    };

    setSaving(true);
    try {
      if (isEditing) {
        await apiClient.put(`/employees/${editingId}`, payload);
      } else {
        await apiClient.post("/employees", payload);
      }
      resetForm();
      await loadEmployees();
    } catch (err) {
      setFormError(extractErrorMessage(err, "Не удалось сохранить сотрудника"));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(employee) {
    const ok = window.confirm(
      `Удалить сотрудника «${employee.full_name}»? Действие необратимо.`
    );
    if (!ok) return;

    setError("");
    try {
      await apiClient.delete(`/employees/${employee.id}`);
      // Если удалили редактируемого сотрудника — сбрасываем форму.
      if (editingId === employee.id) {
        resetForm();
      }
      // Если на странице остался один элемент — шагнём на предыдущую страницу.
      if (employees.length === 1 && page > 0) {
        setPage((p) => p - 1);
      } else {
        await loadEmployees();
      }
    } catch (err) {
      setError(extractErrorMessage(err, "Не удалось удалить сотрудника"));
    }
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasPrev = page > 0;
  const hasNext = page + 1 < pageCount;

  const rangeLabel = useMemo(() => {
    if (total === 0) return "0";
    const from = page * PAGE_SIZE + 1;
    const to = Math.min(total, page * PAGE_SIZE + employees.length);
    return `${from}–${to} из ${total}`;
  }, [page, employees.length, total]);

  return (
    <section className="page">
      <div className="page-header">
        <h1>Сотрудники</h1>
        <span className="muted">Всего: {total}</span>
      </div>

      {!canManage && (
        <p className="page-intro">
          Режим просмотра: создание, редактирование и удаление доступны только администратору.
        </p>
      )}

      {/* Форма создания/редактирования — только для admin */}
      {canManage && (
        <div className="card form-card">
          <h2 className="card-title">
            {isEditing ? "Редактирование сотрудника" : "Новый сотрудник"}
          </h2>
          <form className="form" onSubmit={handleSubmit}>
            <div className="form-grid">
              <label className="form-field">
                <span>ФИО *</span>
                <input
                  type="text"
                  value={form.full_name}
                  onChange={(e) => updateField("full_name", e.target.value)}
                  placeholder="Иванов Иван Иванович"
                  maxLength={255}
                  required
                />
              </label>
              <label className="form-field">
                <span>Должность *</span>
                <input
                  type="text"
                  value={form.position}
                  onChange={(e) => updateField("position", e.target.value)}
                  placeholder="инженер"
                  maxLength={255}
                  required
                />
              </label>
              <label className="form-field">
                <span>Отдел *</span>
                <input
                  type="text"
                  value={form.department}
                  onChange={(e) => updateField("department", e.target.value)}
                  placeholder="технический отдел"
                  maxLength={255}
                  required
                />
              </label>
              <label className="form-field">
                <span>Телефон</span>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => updateField("phone", e.target.value)}
                  placeholder="+79990001122"
                  maxLength={50}
                />
              </label>
              <label className="form-field">
                <span>Email</span>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => updateField("email", e.target.value)}
                  placeholder="ivanov@example.com"
                />
              </label>
              <label className="form-field form-field-check">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => updateField("is_active", e.target.checked)}
                />
                <span>Активен</span>
              </label>
            </div>

            {formError && <ErrorMessage message={formError} />}

            <div className="form-actions">
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? "Сохранение…" : isEditing ? "Сохранить" : "Добавить"}
              </button>
              {isEditing && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={resetForm}
                  disabled={saving}
                >
                  Отмена
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* Поиск */}
      <div className="toolbar">
        <input
          type="search"
          className="toolbar-search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Поиск по ФИО, отделу или должности…"
        />
      </div>

      {error && <ErrorMessage message={error} />}

      {/* Таблица сотрудников */}
      <div className="card table-card">
        {loading ? (
          <p className="muted table-empty">Загрузка…</p>
        ) : employees.length === 0 ? (
          <p className="muted table-empty">
            {appliedSearch ? "Ничего не найдено." : "Сотрудники не добавлены."}
          </p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>ФИО</th>
                <th>Должность</th>
                <th>Отдел</th>
                <th>Телефон</th>
                <th>Email</th>
                <th>Статус</th>
                {canManage && <th className="col-actions">Действия</th>}
              </tr>
            </thead>
            <tbody>
              {employees.map((emp) => (
                <tr key={emp.id}>
                  <td>{emp.full_name}</td>
                  <td>{emp.position}</td>
                  <td>{emp.department}</td>
                  <td>{emp.phone || <span className="muted">—</span>}</td>
                  <td>{emp.email || <span className="muted">—</span>}</td>
                  <td>
                    <span className={`badge ${emp.is_active ? "badge-yes" : "badge-no"}`}>
                      {emp.is_active ? "Активен" : "Неактивен"}
                    </span>
                  </td>
                  {canManage && (
                    <td className="col-actions">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => startEdit(emp)}
                      >
                        Изменить
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => handleDelete(emp)}
                      >
                        Удалить
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Паг. через skip/limit */}
      {total > PAGE_SIZE && (
        <div className="pagination">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            disabled={!hasPrev || loading}
          >
            Назад
          </button>
          <span className="muted">{rangeLabel}</span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setPage((p) => p + 1)}
            disabled={!hasNext || loading}
          >
            Вперёд
          </button>
        </div>
      )}
    </section>
  );
}
