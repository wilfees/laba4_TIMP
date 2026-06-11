import { useCallback, useEffect, useMemo, useState } from "react";
import apiClient, { extractErrorMessage } from "../api/client";
import ErrorMessage from "../components/ErrorMessage";
import StatusBadge from "../components/StatusBadge";

const PAGE_SIZE = 50;

const TX_STATUSES = [
  { value: "active", label: "Активна" },
  { value: "returned", label: "Возвращён" },
  { value: "overdue", label: "Просрочен" },
  { value: "lost", label: "Утерян" },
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
  });
}

const EMPTY_FILTERS = {
  employee_id: "",
  key_id: "",
  status: "",
  date_from: "",
  date_to: "",
};

export default function TransactionsPage() {
  // Режим: "all" (GET /transactions) или "current" (GET /transactions/current-issued).
  const [mode, setMode] = useState("all");

  const [transactions, setTransactions] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);

  // Справочники для сопоставления id -> читаемые значения.
  const [employees, setEmployees] = useState([]);
  const [keys, setKeys] = useState([]);

  // Фильтры (только в режиме "all").
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState(EMPTY_FILTERS);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const employeeNameById = useMemo(() => {
    const map = new Map();
    employees.forEach((e) => map.set(e.id, e.full_name));
    return map;
  }, [employees]);

  const keyLabelById = useMemo(() => {
    const map = new Map();
    keys.forEach((k) =>
      map.set(k.id, `${k.inventory_number}${k.key_label ? ` (${k.key_label})` : ""}`)
    );
    return map;
  }, [keys]);

  // Загрузка справочников сотрудников и ключей.
  const loadRefs = useCallback(async () => {
    try {
      const [empRes, keysRes] = await Promise.all([
        apiClient.get("/employees", { params: { skip: 0, limit: 100 } }),
        apiClient.get("/keys", { params: { skip: 0, limit: 100 } }),
      ]);
      setEmployees(empRes.data.items || []);
      setKeys(keysRes.data.items || []);
    } catch {
      setEmployees([]);
      setKeys([]);
    }
  }, []);

  // Загрузка операций в зависимости от режима.
  const loadTransactions = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      if (mode === "current") {
        // Все активные выдачи — массив без пагинации.
        const { data } = await apiClient.get("/transactions/current-issued");
        const items = Array.isArray(data) ? data : [];
        setTransactions(items);
        setTotal(items.length);
      } else {
        const params = { skip: page * PAGE_SIZE, limit: PAGE_SIZE };
        if (appliedFilters.employee_id) params.employee_id = Number(appliedFilters.employee_id);
        if (appliedFilters.key_id) params.key_id = Number(appliedFilters.key_id);
        if (appliedFilters.status) params.status = appliedFilters.status;
        if (appliedFilters.date_from) params.date_from = new Date(appliedFilters.date_from).toISOString();
        if (appliedFilters.date_to) params.date_to = new Date(appliedFilters.date_to).toISOString();

        const { data } = await apiClient.get("/transactions", { params });
        setTransactions(data.items || []);
        setTotal(data.total || 0);
      }
    } catch (err) {
      setError(extractErrorMessage(err, "Не удалось загрузить журнал операций"));
      setTransactions([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [mode, page, appliedFilters]);

  useEffect(() => {
    loadRefs();
  }, [loadRefs]);

  useEffect(() => {
    loadTransactions();
  }, [loadTransactions]);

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

  function showAll() {
    setMode("all");
    setPage(0);
  }

  function showCurrent() {
    setMode("current");
    setPage(0);
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasPrev = page > 0;
  const hasNext = page + 1 < pageCount;

  const rangeLabel = useMemo(() => {
    if (total === 0) return "0";
    const from = page * PAGE_SIZE + 1;
    const to = Math.min(total, page * PAGE_SIZE + transactions.length);
    return `${from}–${to} из ${total}`;
  }, [page, transactions.length, total]);

  const isAll = mode === "all";

  return (
    <section className="page">
      <div className="page-header">
        <h1>Журнал операций</h1>
        <span className="muted">Всего: {total}</span>
      </div>

      {/* Переключение режимов */}
      <div className="toolbar">
        <button
          type="button"
          className={`btn btn-sm ${isAll ? "btn-primary" : "btn-secondary"}`}
          onClick={showAll}
        >
          Показать все операции
        </button>
        <button
          type="button"
          className={`btn btn-sm ${!isAll ? "btn-primary" : "btn-secondary"}`}
          onClick={showCurrent}
        >
          Ключи на руках
        </button>
      </div>

      {/* Фильтры (только в режиме «все операции») */}
      {isAll && (
        <div className="toolbar">
          <select
            className="toolbar-input"
            value={filters.employee_id}
            onChange={(e) => updateFilter("employee_id", e.target.value)}
          >
            <option value="">Любой сотрудник</option>
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.full_name}
              </option>
            ))}
          </select>
          <select
            className="toolbar-input"
            value={filters.key_id}
            onChange={(e) => updateFilter("key_id", e.target.value)}
          >
            <option value="">Любой ключ</option>
            {keys.map((k) => (
              <option key={k.id} value={k.id}>
                {k.inventory_number}
              </option>
            ))}
          </select>
          <select
            className="toolbar-input"
            value={filters.status}
            onChange={(e) => updateFilter("status", e.target.value)}
          >
            <option value="">Любой статус</option>
            {TX_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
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
        </div>
      )}

      {error && <ErrorMessage message={error} />}

      {/* Таблица операций */}
      <div className="card table-card">
        {loading ? (
          <p className="muted table-empty">Загрузка…</p>
        ) : transactions.length === 0 ? (
          <p className="muted table-empty">
            {isAll ? "Операции не найдены." : "Сейчас нет ключей на руках."}
          </p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Ключ</th>
                <th>Сотрудник</th>
                <th>Выдал</th>
                <th>Принял</th>
                <th>Выдан</th>
                <th>Вернуть до</th>
                <th>Возвращён</th>
                <th>Статус</th>
                <th>Комментарий</th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((tx) => (
                <tr key={tx.id}>
                  <td>{tx.id}</td>
                  <td>
                    {keyLabelById.get(tx.key_id) || (
                      <span className="muted">#{tx.key_id}</span>
                    )}
                  </td>
                  <td>
                    {employeeNameById.get(tx.employee_id) || (
                      <span className="muted">#{tx.employee_id}</span>
                    )}
                  </td>
                  <td>
                    {tx.issued_by_user_id != null ? (
                      <span className="muted">#{tx.issued_by_user_id}</span>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td>
                    {tx.returned_to_user_id != null ? (
                      <span className="muted">#{tx.returned_to_user_id}</span>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td>{formatDateTime(tx.issued_at)}</td>
                  <td>{formatDateTime(tx.due_at)}</td>
                  <td>{formatDateTime(tx.returned_at)}</td>
                  <td>
                    <StatusBadge status={tx.status} />
                  </td>
                  <td>{tx.comment || <span className="muted">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Пагинация (только в режиме «все операции») */}
      {isAll && total > PAGE_SIZE && (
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
