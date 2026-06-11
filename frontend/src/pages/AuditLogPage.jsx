import { useCallback, useEffect, useMemo, useState } from "react";
import apiClient, { extractErrorMessage } from "../api/client";
import ErrorMessage from "../components/ErrorMessage";

const PAGE_SIZE = 50;

// Известные значения action (для фильтра и читаемых подписей).
const ACTIONS = [
  "USER_REGISTERED",
  "LOGIN_SUCCESS",
  "LOGIN_FAILED",
  "EMPLOYEE_CREATED",
  "EMPLOYEE_UPDATED",
  "EMPLOYEE_DELETED",
  "ROOM_CREATED",
  "ROOM_UPDATED",
  "ROOM_DELETED",
  "KEY_CREATED",
  "KEY_UPDATED",
  "KEY_DELETED",
  "KEY_ISSUED",
  "KEY_RETURNED",
];

const ENTITY_TYPES = [
  "user",
  "employee",
  "room",
  "key",
  "key_transaction",
];

// Читаемый формат даты/времени; пустые значения -> «—».
function formatDateTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

const EMPTY_FILTERS = {
  user_id: "",
  action: "",
  entity_type: "",
  date_from: "",
  date_to: "",
};

export default function AuditLogPage() {
  const [logs, setLogs] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);

  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState(EMPTY_FILTERS);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Загрузка журнала действий (только skip/limit + фильтры).
  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = { skip: page * PAGE_SIZE, limit: PAGE_SIZE };
      if (appliedFilters.user_id) params.user_id = Number(appliedFilters.user_id);
      if (appliedFilters.action) params.action = appliedFilters.action;
      if (appliedFilters.entity_type) params.entity_type = appliedFilters.entity_type;
      if (appliedFilters.date_from) params.date_from = new Date(appliedFilters.date_from).toISOString();
      if (appliedFilters.date_to) params.date_to = new Date(appliedFilters.date_to).toISOString();

      const { data } = await apiClient.get("/audit-log", { params });
      setLogs(data.items || []);
      setTotal(data.total || 0);
    } catch (err) {
      setError(extractErrorMessage(err, "Не удалось загрузить журнал действий"));
      setLogs([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [page, appliedFilters]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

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

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasPrev = page > 0;
  const hasNext = page + 1 < pageCount;

  const rangeLabel = useMemo(() => {
    if (total === 0) return "0";
    const from = page * PAGE_SIZE + 1;
    const to = Math.min(total, page * PAGE_SIZE + logs.length);
    return `${from}–${to} из ${total}`;
  }, [page, logs.length, total]);

  return (
    <section className="page">
      <div className="page-header">
        <h1>Журнал действий</h1>
        <span className="muted">Всего: {total}</span>
      </div>

      {/* Фильтры + обновление */}
      <div className="toolbar">
        <input
          type="number"
          className="toolbar-input toolbar-input-sm"
          value={filters.user_id}
          onChange={(e) => updateFilter("user_id", e.target.value)}
          placeholder="user_id"
        />
        <select
          className="toolbar-input"
          value={filters.action}
          onChange={(e) => updateFilter("action", e.target.value)}
        >
          <option value="">Любое действие</option>
          {ACTIONS.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <select
          className="toolbar-input"
          value={filters.entity_type}
          onChange={(e) => updateFilter("entity_type", e.target.value)}
        >
          <option value="">Любой тип объекта</option>
          {ENTITY_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <label className="toolbar-date">
          <span className="muted">С</span>
          <input
            type="date"
            className="toolbar-input"
            value={filters.date_from}
            onChange={(e) => updateFilter("date_from", e.target.value)}
          />
        </label>
        <label className="toolbar-date">
          <span className="muted">По</span>
          <input
            type="date"
            className="toolbar-input"
            value={filters.date_to}
            onChange={(e) => updateFilter("date_to", e.target.value)}
          />
        </label>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={loadLogs}
          disabled={loading}
        >
          Обновить журнал
        </button>
      </div>

      {error && <ErrorMessage message={error} />}

      {/* Таблица событий */}
      <div className="card table-card">
        {loading ? (
          <p className="muted table-empty">Загрузка…</p>
        ) : logs.length === 0 ? (
          <p className="muted table-empty">Журнал действий пуст.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Дата и время</th>
                <th>Пользователь</th>
                <th>Действие</th>
                <th>Тип объекта</th>
                <th>ID объекта</th>
                <th>IP-адрес</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.id}>
                  <td>{log.id}</td>
                  <td>{formatDateTime(log.created_at)}</td>
                  <td>
                    {log.user_id != null ? (
                      <span className="muted">#{log.user_id}</span>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td>
                    <span className="badge badge-action">{log.action}</span>
                  </td>
                  <td>{log.entity_type || <span className="muted">—</span>}</td>
                  <td>
                    {log.entity_id != null ? (
                      log.entity_id
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td>{log.ip_address || <span className="muted">—</span>}</td>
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
