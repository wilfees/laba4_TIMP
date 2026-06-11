import { useCallback, useEffect, useMemo, useState } from "react";
import apiClient, { extractErrorMessage } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import ErrorMessage from "../components/ErrorMessage";

const PAGE_SIZE = 50;

const SECURITY_LEVELS = [
  { value: "low", label: "Низкий" },
  { value: "medium", label: "Средний" },
  { value: "high", label: "Высокий" },
];
const SECURITY_LABELS = {
  low: "Низкий",
  medium: "Средний",
  high: "Высокий",
};

// Пустая форма нового помещения.
const EMPTY_FORM = {
  building: "",
  floor: "0",
  room_number: "",
  room_name: "",
  room_type: "",
  security_level: "low",
  responsible_employee_id: "",
};

export default function RoomsPage() {
  const { currentUser } = useAuth();
  const canManage = currentUser?.role === "admin"; // CRUD доступен только admin

  const [rooms, setRooms] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0); // 0-based; skip = page * PAGE_SIZE

  // Справочник сотрудников для выбора ответственного и отображения имени.
  const [employees, setEmployees] = useState([]);

  // Фильтры.
  const [filters, setFilters] = useState({
    search: "",
    building: "",
    floor: "",
    security_level: "",
  });
  const [appliedFilters, setAppliedFilters] = useState(filters);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Состояние формы создания/редактирования.
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null); // null => режим создания
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const isEditing = editingId !== null;

  // Карта id -> ФИО для отображения ответственного в таблице.
  const employeeNameById = useMemo(() => {
    const map = new Map();
    employees.forEach((e) => map.set(e.id, e.full_name));
    return map;
  }, [employees]);

  // Загрузка списка сотрудников (для select ответственного).
  const loadEmployees = useCallback(async () => {
    try {
      const { data } = await apiClient.get("/employees", {
        params: { skip: 0, limit: 100 },
      });
      setEmployees(data.items || []);
    } catch {
      // Не критично для просмотра помещений — молча игнорируем.
      setEmployees([]);
    }
  }, []);

  // Загрузка списка помещений (только skip/limit + фильтры).
  const loadRooms = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = { skip: page * PAGE_SIZE, limit: PAGE_SIZE };
      if (appliedFilters.search.trim()) params.search = appliedFilters.search.trim();
      if (appliedFilters.building.trim()) params.building = appliedFilters.building.trim();
      if (appliedFilters.floor !== "") params.floor = Number(appliedFilters.floor);
      if (appliedFilters.security_level) params.security_level = appliedFilters.security_level;

      const { data } = await apiClient.get("/rooms", { params });
      setRooms(data.items || []);
      setTotal(data.total || 0);
    } catch (err) {
      setError(extractErrorMessage(err, "Не удалось загрузить список помещений"));
      setRooms([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [page, appliedFilters]);

  useEffect(() => {
    loadEmployees();
  }, [loadEmployees]);

  useEffect(() => {
    loadRooms();
  }, [loadRooms]);

  // Дебаунс применения фильтров: через 400 мс после остановки ввода.
  useEffect(() => {
    const handle = setTimeout(() => {
      setAppliedFilters(filters);
      setPage(0);
    }, 400);
    return () => clearTimeout(handle);
  }, [filters]);

  function updateFilter(name, value) {
    setFilters((prev) => ({ ...prev, [name]: value }));
  }

  function updateField(name, value) {
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  function resetForm() {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setFormError("");
  }

  // Заполнение формы данными выбранного помещения для редактирования.
  function startEdit(room) {
    setEditingId(room.id);
    setFormError("");
    setForm({
      building: room.building || "",
      floor: String(room.floor ?? 0),
      room_number: room.room_number || "",
      room_name: room.room_name || "",
      room_type: room.room_type || "",
      security_level: room.security_level || "low",
      responsible_employee_id:
        room.responsible_employee_id != null ? String(room.responsible_employee_id) : "",
    });
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError("");

    if (
      !form.building.trim() ||
      !form.room_number.trim() ||
      !form.room_name.trim() ||
      !form.room_type.trim()
    ) {
      setFormError("Поля «Здание», «Номер», «Название» и «Тип» обязательны.");
      return;
    }
    if (form.floor === "" || Number.isNaN(Number(form.floor))) {
      setFormError("Поле «Этаж» должно быть числом.");
      return;
    }

    const payload = {
      building: form.building.trim(),
      floor: Number(form.floor),
      room_number: form.room_number.trim(),
      room_name: form.room_name.trim(),
      room_type: form.room_type.trim(),
      security_level: form.security_level,
      responsible_employee_id: form.responsible_employee_id
        ? Number(form.responsible_employee_id)
        : null,
    };

    setSaving(true);
    try {
      if (isEditing) {
        await apiClient.put(`/rooms/${editingId}`, payload);
      } else {
        await apiClient.post("/rooms", payload);
      }
      resetForm();
      await loadRooms();
    } catch (err) {
      setFormError(extractErrorMessage(err, "Не удалось сохранить помещение"));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(room) {
    const ok = window.confirm(
      `Удалить помещение «${room.room_name}» (${room.room_number})? Действие необратимо.`
    );
    if (!ok) return;

    setError("");
    try {
      await apiClient.delete(`/rooms/${room.id}`);
      if (editingId === room.id) {
        resetForm();
      }
      if (rooms.length === 1 && page > 0) {
        setPage((p) => p - 1);
      } else {
        await loadRooms();
      }
    } catch (err) {
      // Частый кейс: помещение связано с ключами (400) — показываем сообщение backend.
      setError(
        extractErrorMessage(
          err,
          "Не удалось удалить помещение. Возможно, к нему привязаны ключи."
        )
      );
    }
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasPrev = page > 0;
  const hasNext = page + 1 < pageCount;

  const rangeLabel = useMemo(() => {
    if (total === 0) return "0";
    const from = page * PAGE_SIZE + 1;
    const to = Math.min(total, page * PAGE_SIZE + rooms.length);
    return `${from}–${to} из ${total}`;
  }, [page, rooms.length, total]);

  return (
    <section className="page">
      <div className="page-header">
        <h1>Помещения</h1>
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
            {isEditing ? "Редактирование помещения" : "Новое помещение"}
          </h2>
          <form className="form" onSubmit={handleSubmit}>
            <div className="form-grid">
              <label className="form-field">
                <span>Здание *</span>
                <input
                  type="text"
                  value={form.building}
                  onChange={(e) => updateField("building", e.target.value)}
                  placeholder="Главный корпус"
                  maxLength={255}
                  required
                />
              </label>
              <label className="form-field">
                <span>Этаж *</span>
                <input
                  type="number"
                  value={form.floor}
                  onChange={(e) => updateField("floor", e.target.value)}
                  placeholder="1"
                  required
                />
              </label>
              <label className="form-field">
                <span>Номер *</span>
                <input
                  type="text"
                  value={form.room_number}
                  onChange={(e) => updateField("room_number", e.target.value)}
                  placeholder="101"
                  maxLength={50}
                  required
                />
              </label>
              <label className="form-field">
                <span>Название *</span>
                <input
                  type="text"
                  value={form.room_name}
                  onChange={(e) => updateField("room_name", e.target.value)}
                  placeholder="Кабинет службы безопасности"
                  maxLength={255}
                  required
                />
              </label>
              <label className="form-field">
                <span>Тип *</span>
                <input
                  type="text"
                  value={form.room_type}
                  onChange={(e) => updateField("room_type", e.target.value)}
                  placeholder="office"
                  maxLength={100}
                  required
                />
              </label>
              <label className="form-field">
                <span>Уровень доступа *</span>
                <select
                  value={form.security_level}
                  onChange={(e) => updateField("security_level", e.target.value)}
                >
                  {SECURITY_LEVELS.map((lvl) => (
                    <option key={lvl.value} value={lvl.value}>
                      {lvl.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-field">
                <span>Ответственный</span>
                <select
                  value={form.responsible_employee_id}
                  onChange={(e) => updateField("responsible_employee_id", e.target.value)}
                >
                  <option value="">— не назначен —</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.full_name}
                    </option>
                  ))}
                </select>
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

      {/* Фильтры */}
      <div className="toolbar">
        <input
          type="search"
          className="toolbar-search"
          value={filters.search}
          onChange={(e) => updateFilter("search", e.target.value)}
          placeholder="Поиск по номеру или названию…"
        />
        <input
          type="text"
          className="toolbar-input"
          value={filters.building}
          onChange={(e) => updateFilter("building", e.target.value)}
          placeholder="Здание"
        />
        <input
          type="number"
          className="toolbar-input toolbar-input-sm"
          value={filters.floor}
          onChange={(e) => updateFilter("floor", e.target.value)}
          placeholder="Этаж"
        />
        <select
          className="toolbar-input"
          value={filters.security_level}
          onChange={(e) => updateFilter("security_level", e.target.value)}
        >
          <option value="">Любой уровень</option>
          {SECURITY_LEVELS.map((lvl) => (
            <option key={lvl.value} value={lvl.value}>
              {lvl.label}
            </option>
          ))}
        </select>
      </div>

      {error && <ErrorMessage message={error} />}

      {/* Таблица помещений */}
      <div className="card table-card">
        {loading ? (
          <p className="muted table-empty">Загрузка…</p>
        ) : rooms.length === 0 ? (
          <p className="muted table-empty">Помещения не найдены.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Здание</th>
                <th>Этаж</th>
                <th>Номер</th>
                <th>Название</th>
                <th>Тип</th>
                <th>Уровень</th>
                <th>Ответственный</th>
                {canManage && <th className="col-actions">Действия</th>}
              </tr>
            </thead>
            <tbody>
              {rooms.map((room) => (
                <tr key={room.id}>
                  <td>{room.building}</td>
                  <td>{room.floor}</td>
                  <td>{room.room_number}</td>
                  <td>{room.room_name}</td>
                  <td>{room.room_type}</td>
                  <td>
                    <span className={`badge badge-level-${room.security_level}`}>
                      {SECURITY_LABELS[room.security_level] || room.security_level}
                    </span>
                  </td>
                  <td>
                    {room.responsible_employee_id != null ? (
                      employeeNameById.get(room.responsible_employee_id) || (
                        <span className="muted">#{room.responsible_employee_id}</span>
                      )
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  {canManage && (
                    <td className="col-actions">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => startEdit(room)}
                      >
                        Изменить
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => handleDelete(room)}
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

      {/* Пагинация через skip/limit */}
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
