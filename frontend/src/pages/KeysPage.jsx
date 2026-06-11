import { useCallback, useEffect, useMemo, useState } from "react";
import apiClient, { extractErrorMessage } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import ErrorMessage from "../components/ErrorMessage";
import StatusBadge from "../components/StatusBadge";

const PAGE_SIZE = 50;

const KEY_STATUSES = [
  { value: "in_storage", label: "На хранении" },
  { value: "issued", label: "Выдан" },
  { value: "lost", label: "Утерян" },
  { value: "decommissioned", label: "Списан" },
];

// Статусы, которые можно выставить вручную при редактировании.
// "issued" сюда НЕ входит — он появляется только через кнопку «Выдать» (POST /issue).
const EDITABLE_STATUSES = [
  { value: "in_storage", label: "На хранении" },
  { value: "lost", label: "Утерян" },
  { value: "decommissioned", label: "Списан" },
];

// Пустая форма нового ключа.
const EMPTY_FORM = {
  inventory_number: "",
  room_id: "",
  key_label: "",
  status: "in_storage",
};

export default function KeysPage() {
  const { currentUser } = useAuth();
  const role = currentUser?.role;
  const canManage = role === "admin"; // CRUD ключей — только admin
  const canIssueReturn = role === "admin" || role === "security"; // выдача/возврат

  const [keys, setKeys] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0); // 0-based; skip = page * PAGE_SIZE

  // Справочники для select/отображения.
  const [rooms, setRooms] = useState([]);
  const [employees, setEmployees] = useState([]);

  // Фильтры.
  const [filters, setFilters] = useState({
    status: "",
    room_id: "",
    inventory_number: "",
  });
  const [appliedFilters, setAppliedFilters] = useState(filters);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Форма создания/редактирования.
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [editingStatus, setEditingStatus] = useState(null); // исходный статус редактируемого ключа
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const isEditing = editingId !== null;
  // Выданный ключ нельзя редактировать по статусу — сначала его нужно вернуть.
  const isIssuedLocked = isEditing && editingStatus === "issued";

  // Диалог выдачи/возврата: { mode: "issue"|"return", key }.
  const [actionDialog, setActionDialog] = useState(null);
  const [issueForm, setIssueForm] = useState({ employee_id: "", due_at: "", comment: "" });
  const [returnComment, setReturnComment] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionBusy, setActionBusy] = useState(false);

  // Карта room_id -> читаемое имя помещения.
  const roomLabelById = useMemo(() => {
    const map = new Map();
    rooms.forEach((r) => map.set(r.id, `${r.room_number} — ${r.room_name}`));
    return map;
  }, [rooms]);

  // Загрузка справочников помещений и сотрудников.
  const loadRefs = useCallback(async () => {
    try {
      const [roomsRes, empRes] = await Promise.all([
        apiClient.get("/rooms", { params: { skip: 0, limit: 100 } }),
        apiClient.get("/employees", { params: { skip: 0, limit: 100 } }),
      ]);
      setRooms(roomsRes.data.items || []);
      setEmployees(empRes.data.items || []);
    } catch {
      // Не критично для просмотра ключей.
      setRooms([]);
      setEmployees([]);
    }
  }, []);

  // Загрузка списка ключей (skip/limit + фильтры).
  const loadKeys = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = { skip: page * PAGE_SIZE, limit: PAGE_SIZE };
      if (appliedFilters.status) params.status = appliedFilters.status;
      if (appliedFilters.room_id) params.room_id = Number(appliedFilters.room_id);
      if (appliedFilters.inventory_number.trim())
        params.inventory_number = appliedFilters.inventory_number.trim();

      const { data } = await apiClient.get("/keys", { params });
      setKeys(data.items || []);
      setTotal(data.total || 0);
    } catch (err) {
      setError(extractErrorMessage(err, "Не удалось загрузить список ключей"));
      setKeys([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [page, appliedFilters]);

  useEffect(() => {
    loadRefs();
  }, [loadRefs]);

  useEffect(() => {
    loadKeys();
  }, [loadKeys]);

  // Дебаунс применения фильтров.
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
    setEditingStatus(null);
    setFormError("");
  }

  function startEdit(key) {
    setEditingId(key.id);
    setEditingStatus(key.status);
    setFormError("");
    setForm({
      inventory_number: key.inventory_number || "",
      room_id: key.room_id != null ? String(key.room_id) : "",
      key_label: key.key_label || "",
      status: key.status || "in_storage",
    });
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError("");

    if (!form.inventory_number.trim() || !form.key_label.trim()) {
      setFormError("Поля «Инвентарный номер» и «Подпись ключа» обязательны.");
      return;
    }
    if (!form.room_id) {
      setFormError("Выберите помещение.");
      return;
    }

    const payload = {
      inventory_number: form.inventory_number.trim(),
      room_id: Number(form.room_id),
      key_label: form.key_label.trim(),
    };

    setSaving(true);
    try {
      if (isEditing) {
        // Статус меняем вручную только для невыданных ключей и только на
        // in_storage/lost/decommissioned. Для выданного ключа статус не трогаем —
        // его меняет возврат (POST /return). "issued" вручную выставить нельзя.
        if (!isIssuedLocked) {
          payload.status = form.status;
        }
        await apiClient.put(`/keys/${editingId}`, payload);
      } else {
        // Создание: status не отправляем — backend всегда создаёт ключ "in_storage".
        await apiClient.post("/keys", payload);
      }
      resetForm();
      await loadKeys();
    } catch (err) {
      setFormError(extractErrorMessage(err, "Не удалось сохранить ключ"));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(key) {
    const ok = window.confirm(
      `Удалить ключ «${key.inventory_number}»? Действие необратимо.`
    );
    if (!ok) return;

    setError("");
    try {
      await apiClient.delete(`/keys/${key.id}`);
      if (editingId === key.id) resetForm();
      if (keys.length === 1 && page > 0) {
        setPage((p) => p - 1);
      } else {
        await loadKeys();
      }
    } catch (err) {
      // Частый кейс: ключ выдан (400 «Cannot delete a key that is currently issued»).
      setError(
        extractErrorMessage(err, "Не удалось удалить ключ. Возможно, он сейчас выдан.")
      );
    }
  }

  // ---- Диалог выдачи / возврата ----
  function openIssue(key) {
    setActionDialog({ mode: "issue", key });
    setIssueForm({ employee_id: "", due_at: "", comment: "" });
    setActionError("");
  }

  function openReturn(key) {
    setActionDialog({ mode: "return", key });
    setReturnComment("");
    setActionError("");
  }

  function closeDialog() {
    setActionDialog(null);
    setActionError("");
  }

  async function submitIssue(event) {
    event.preventDefault();
    setActionError("");

    if (!issueForm.employee_id) {
      setActionError("Выберите сотрудника.");
      return;
    }

    const payload = { employee_id: Number(issueForm.employee_id) };
    if (issueForm.due_at) {
      // datetime-local -> ISO 8601
      payload.due_at = new Date(issueForm.due_at).toISOString();
    }
    if (issueForm.comment.trim()) payload.comment = issueForm.comment.trim();

    setActionBusy(true);
    try {
      await apiClient.post(`/keys/${actionDialog.key.id}/issue`, payload);
      closeDialog();
      await loadKeys();
    } catch (err) {
      // Напр. «Key is not available for issue» или «Employee not found or inactive».
      setActionError(extractErrorMessage(err, "Не удалось выдать ключ"));
    } finally {
      setActionBusy(false);
    }
  }

  async function submitReturn(event) {
    event.preventDefault();
    setActionError("");

    const payload = {};
    if (returnComment.trim()) payload.comment = returnComment.trim();

    setActionBusy(true);
    try {
      await apiClient.post(`/keys/${actionDialog.key.id}/return`, payload);
      closeDialog();
      await loadKeys();
    } catch (err) {
      // Напр. «No active transaction for this key».
      setActionError(extractErrorMessage(err, "Не удалось вернуть ключ"));
    } finally {
      setActionBusy(false);
    }
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasPrev = page > 0;
  const hasNext = page + 1 < pageCount;

  const rangeLabel = useMemo(() => {
    if (total === 0) return "0";
    const from = page * PAGE_SIZE + 1;
    const to = Math.min(total, page * PAGE_SIZE + keys.length);
    return `${from}–${to} из ${total}`;
  }, [page, keys.length, total]);

  const showActionsColumn = canManage || canIssueReturn;

  return (
    <section className="page">
      <div className="page-header">
        <h1>Ключи</h1>
        <span className="muted">Всего: {total}</span>
      </div>

      {!canManage && (
        <p className="page-intro">
          {canIssueReturn
            ? "Режим службы безопасности: доступны просмотр, выдача и возврат ключей."
            : "Режим просмотра."}
        </p>
      )}

      {/* Форма создания/редактирования — только admin */}
      {canManage && (
        <div className="card form-card">
          <h2 className="card-title">
            {isEditing ? "Редактирование ключа" : "Новый ключ"}
          </h2>
          <form className="form" onSubmit={handleSubmit}>
            <div className="form-grid">
              <label className="form-field">
                <span>Инвентарный номер *</span>
                <input
                  type="text"
                  value={form.inventory_number}
                  onChange={(e) => updateField("inventory_number", e.target.value)}
                  placeholder="KEY-001"
                  maxLength={100}
                  required
                />
              </label>
              <label className="form-field">
                <span>Подпись ключа *</span>
                <input
                  type="text"
                  value={form.key_label}
                  onChange={(e) => updateField("key_label", e.target.value)}
                  placeholder="KEY-001"
                  maxLength={255}
                  required
                />
              </label>
              <label className="form-field">
                <span>Помещение *</span>
                <select
                  value={form.room_id}
                  onChange={(e) => updateField("room_id", e.target.value)}
                  required
                >
                  <option value="">— выберите —</option>
                  {rooms.map((room) => (
                    <option key={room.id} value={room.id}>
                      {room.room_number} — {room.room_name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-field">
                <span>Статус</span>
                {!isEditing ? (
                  // Новый ключ всегда «на хранении» — поле только для чтения.
                  <input type="text" value="На хранении" readOnly className="readonly-input" />
                ) : isIssuedLocked ? (
                  // Выданный ключ: статус меняется только возвратом.
                  <input
                    type="text"
                    value="Выдан — верните ключ, чтобы изменить статус"
                    readOnly
                    className="readonly-input"
                  />
                ) : (
                  <select
                    value={form.status}
                    onChange={(e) => updateField("status", e.target.value)}
                  >
                    {EDITABLE_STATUSES.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                )}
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
          value={filters.inventory_number}
          onChange={(e) => updateFilter("inventory_number", e.target.value)}
          placeholder="Поиск по инвентарному номеру…"
        />
        <select
          className="toolbar-input"
          value={filters.status}
          onChange={(e) => updateFilter("status", e.target.value)}
        >
          <option value="">Любой статус</option>
          {KEY_STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        <select
          className="toolbar-input"
          value={filters.room_id}
          onChange={(e) => updateFilter("room_id", e.target.value)}
        >
          <option value="">Любое помещение</option>
          {rooms.map((room) => (
            <option key={room.id} value={room.id}>
              {room.room_number} — {room.room_name}
            </option>
          ))}
        </select>
      </div>

      {error && <ErrorMessage message={error} />}

      {/* Таблица ключей */}
      <div className="card table-card">
        {loading ? (
          <p className="muted table-empty">Загрузка…</p>
        ) : keys.length === 0 ? (
          <p className="muted table-empty">Ключи не найдены.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Инв. номер</th>
                <th>Подпись</th>
                <th>Помещение</th>
                <th>Статус</th>
                {showActionsColumn && <th className="col-actions">Действия</th>}
              </tr>
            </thead>
            <tbody>
              {keys.map((key) => (
                <tr key={key.id}>
                  <td>{key.inventory_number}</td>
                  <td>{key.key_label}</td>
                  <td>
                    {roomLabelById.get(key.room_id) || (
                      <span className="muted">#{key.room_id}</span>
                    )}
                  </td>
                  <td>
                    <StatusBadge status={key.status} />
                  </td>
                  {showActionsColumn && (
                    <td className="col-actions">
                      {canIssueReturn && key.status === "in_storage" && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => openIssue(key)}
                        >
                          Выдать
                        </button>
                      )}
                      {canIssueReturn && key.status === "issued" && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => openReturn(key)}
                        >
                          Вернуть
                        </button>
                      )}
                      {canManage && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => startEdit(key)}
                        >
                          Изменить
                        </button>
                      )}
                      {canManage && (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => handleDelete(key)}
                        >
                          Удалить
                        </button>
                      )}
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

      {/* Модальный диалог выдачи / возврата */}
      {actionDialog && (
        <div className="modal-overlay" onClick={closeDialog}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            {actionDialog.mode === "issue" ? (
              <form className="form" onSubmit={submitIssue}>
                <h2 className="card-title">
                  Выдать ключ «{actionDialog.key.inventory_number}»
                </h2>
                <label className="form-field">
                  <span>Сотрудник *</span>
                  <select
                    value={issueForm.employee_id}
                    onChange={(e) =>
                      setIssueForm((p) => ({ ...p, employee_id: e.target.value }))
                    }
                    required
                  >
                    <option value="">— выберите —</option>
                    {employees
                      .filter((emp) => emp.is_active)
                      .map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.full_name}
                        </option>
                      ))}
                  </select>
                </label>
                <label className="form-field">
                  <span>Вернуть до</span>
                  <input
                    type="datetime-local"
                    value={issueForm.due_at}
                    onChange={(e) =>
                      setIssueForm((p) => ({ ...p, due_at: e.target.value }))
                    }
                  />
                </label>
                <label className="form-field">
                  <span>Комментарий</span>
                  <input
                    type="text"
                    value={issueForm.comment}
                    onChange={(e) =>
                      setIssueForm((p) => ({ ...p, comment: e.target.value }))
                    }
                    placeholder="Временный доступ"
                  />
                </label>

                {actionError && <ErrorMessage message={actionError} />}

                <div className="form-actions">
                  <button type="submit" className="btn btn-primary" disabled={actionBusy}>
                    {actionBusy ? "Выдача…" : "Выдать"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={closeDialog}
                    disabled={actionBusy}
                  >
                    Отмена
                  </button>
                </div>
              </form>
            ) : (
              <form className="form" onSubmit={submitReturn}>
                <h2 className="card-title">
                  Вернуть ключ «{actionDialog.key.inventory_number}»
                </h2>
                <label className="form-field">
                  <span>Комментарий</span>
                  <input
                    type="text"
                    value={returnComment}
                    onChange={(e) => setReturnComment(e.target.value)}
                    placeholder="Ключ возвращён"
                  />
                </label>

                {actionError && <ErrorMessage message={actionError} />}

                <div className="form-actions">
                  <button type="submit" className="btn btn-primary" disabled={actionBusy}>
                    {actionBusy ? "Возврат…" : "Вернуть"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={closeDialog}
                    disabled={actionBusy}
                  >
                    Отмена
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
