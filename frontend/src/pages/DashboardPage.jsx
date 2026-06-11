import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import apiClient from "../api/client";
import { useAuth } from "../auth/AuthContext";
import ErrorMessage from "../components/ErrorMessage";
import StatusBadge from "../components/StatusBadge";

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

export default function DashboardPage() {
  const { currentUser } = useAuth();
  const role = currentUser?.role;
  // Списки в Dashboard доступны только admin/security.
  const canViewData = role === "admin" || role === "security";

  const [keys, setKeys] = useState([]);
  const [keysTotal, setKeysTotal] = useState(0);
  const [currentIssued, setCurrentIssued] = useState([]);
  const [recent, setRecent] = useState([]);
  const [transactionsTotal, setTransactionsTotal] = useState(0);
  const [rooms, setRooms] = useState([]);
  const [roomsTotal, setRoomsTotal] = useState(0);
  const [employees, setEmployees] = useState([]);
  const [employeesTotal, setEmployeesTotal] = useState(0);

  const [loading, setLoading] = useState(canViewData);
  const [partialError, setPartialError] = useState("");

  // Карты для сопоставления id -> читаемые значения.
  const keyLabelById = useMemo(() => {
    const map = new Map();
    keys.forEach((k) =>
      map.set(k.id, `${k.inventory_number}${k.key_label ? ` (${k.key_label})` : ""}`)
    );
    return map;
  }, [keys]);

  const employeeNameById = useMemo(() => {
    const map = new Map();
    employees.forEach((e) => map.set(e.id, e.full_name));
    return map;
  }, [employees]);

  const loadDashboard = useCallback(async () => {
    if (!canViewData) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setPartialError("");

    // allSettled: частичный сбой не должен ломать всю панель.
    const [keysRes, issuedRes, txRes, roomsRes, empRes] = await Promise.allSettled([
      apiClient.get("/keys", { params: { skip: 0, limit: 100 } }),
      apiClient.get("/transactions/current-issued"),
      apiClient.get("/transactions", { params: { skip: 0, limit: 50 } }),
      apiClient.get("/rooms", { params: { skip: 0, limit: 100 } }),
      apiClient.get("/employees", { params: { skip: 0, limit: 100 } }),
    ]);

    let failed = false;

    if (keysRes.status === "fulfilled") {
      setKeys(keysRes.value.data.items || []);
      setKeysTotal(keysRes.value.data.total || 0);
    } else failed = true;

    if (issuedRes.status === "fulfilled") {
      setCurrentIssued(Array.isArray(issuedRes.value.data) ? issuedRes.value.data : []);
    } else failed = true;

    if (txRes.status === "fulfilled") {
      setRecent(txRes.value.data.items || []);
      setTransactionsTotal(txRes.value.data.total || 0);
    } else failed = true;

    if (roomsRes.status === "fulfilled") {
      setRooms(roomsRes.value.data.items || []);
      setRoomsTotal(roomsRes.value.data.total || 0);
    } else failed = true;

    if (empRes.status === "fulfilled") {
      setEmployees(empRes.value.data.items || []);
      setEmployeesTotal(empRes.value.data.total || 0);
    } else failed = true;

    if (failed) {
      setPartialError("Часть данных временно недоступна.");
    }
    setLoading(false);
  }, [canViewData]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  // Подсчёт ключей по статусам (по загруженной выборке до 100 шт.).
  const keyStats = useMemo(() => {
    const stats = { in_storage: 0, issued: 0, lost: 0, decommissioned: 0 };
    keys.forEach((k) => {
      if (stats[k.status] != null) stats[k.status] += 1;
    });
    return stats;
  }, [keys]);

  const recentTop = recent.slice(0, 5);

  // Личный кабинет для роли employee: административные данные не загружаются.
  if (!canViewData) {
    return (
      <section className="page">
        <div className="page-header">
          <h1>Личный кабинет пользователя</h1>
          {currentUser && (
            <span className="muted">
              {currentUser.username} · <StatusBadge status={role} />
            </span>
          )}
        </div>

        <p className="page-intro">
          Вы вошли в систему с ограниченными правами. Вам доступен просмотр профиля учётной
          записи. Операции с ключами выполняются администратором или сотрудником службы
          безопасности.
        </p>

        <div className="card-grid">
          <div className="card stub-card">
            <h2>Профиль учётной записи</h2>
            <p className="muted">Данные вашей учётной записи: логин, email, роль.</p>
            <Link to="/profile" className="btn btn-primary btn-sm">
              Открыть профиль
            </Link>
          </div>
          <div className="card stub-card">
            <h2>Доступ ограничен</h2>
            <p className="muted">
              Для работы с ключами обратитесь к администратору.
            </p>
          </div>
        </div>
      </section>
    );
  }

  const STAT_CARDS = [
    { label: "Всего ключей", value: keysTotal },
    { label: "На хранении", value: keyStats.in_storage, tone: "ok" },
    { label: "На руках", value: keyStats.issued, tone: "info" },
    { label: "Утеряно", value: keyStats.lost, tone: "danger" },
    { label: "Помещений", value: roomsTotal },
    { label: "Сотрудников", value: employeesTotal },
    { label: "Операций в журнале", value: transactionsTotal },
  ];

  return (
    <section className="page">
      <div className="page-header">
        <h1>Панель управления</h1>
        {currentUser && (
          <span className="muted">
            {currentUser.username} · <StatusBadge status={role} />
          </span>
        )}
      </div>

      {partialError && <ErrorMessage message={partialError} />}

      {loading ? (
        <p className="muted table-empty">Загрузка данных…</p>
      ) : (
        <>
          {/* Карточки статистики */}
          <div className="stats-grid">
            {STAT_CARDS.map((s) => (
              <div key={s.label} className={`stat-card${s.tone ? ` stat-${s.tone}` : ""}`}>
                <div className="stat-value">{s.value}</div>
                <div className="stat-label">{s.label}</div>
              </div>
            ))}
          </div>

          {/* Ключи на руках — актуальные активные выдачи */}
          <div className="card dashboard-block">
            <div className="block-header">
              <h2 className="card-title">🗝️ Ключи на руках</h2>
              {currentIssued.length > 0 && (
                <Link to="/transactions" className="muted block-link">
                  Все выданные ключи →
                </Link>
              )}
            </div>
            {currentIssued.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-icon">🗝️</div>
                <h3 className="empty-state-title">Все ключи находятся на хранении</h3>
                <p className="empty-state-text">
                  Активных выдач сейчас нет. Чтобы зафиксировать выдачу, перейдите
                  в раздел ключей и выберите доступный ключ.
                </p>
                <Link to="/keys" className="btn btn-primary btn-sm">
                  Перейти к ключам
                </Link>
              </div>
            ) : (
              <div className="table-card-inner">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Ключ</th>
                      <th>Сотрудник</th>
                      <th>Дата выдачи</th>
                      <th>Срок возврата</th>
                      <th>Статус</th>
                    </tr>
                  </thead>
                  <tbody>
                    {currentIssued.map((tx) => (
                      <tr key={tx.id}>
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
                        <td>{formatDateTime(tx.issued_at)}</td>
                        <td>{formatDateTime(tx.due_at)}</td>
                        <td>
                          <StatusBadge status={tx.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Последние операции — история выдач и возвратов */}
          <div className="card dashboard-block">
            <div className="block-header">
              <h2 className="card-title">📋 Последние операции</h2>
              {recentTop.length > 0 && (
                <Link to="/transactions" className="btn btn-secondary btn-sm">
                  Открыть журнал
                </Link>
              )}
            </div>
            {recentTop.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-icon">📋</div>
                <h3 className="empty-state-title">Журнал операций пуст</h3>
                <p className="empty-state-text">
                  После первой выдачи или возврата ключа здесь появятся последние действия.
                </p>
                <Link to="/transactions" className="btn btn-primary btn-sm">
                  Открыть журнал операций
                </Link>
              </div>
            ) : (
              <div className="table-card-inner">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Статус</th>
                      <th>Ключ</th>
                      <th>Сотрудник</th>
                      <th>Дата</th>
                      <th>Комментарий</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentTop.map((tx) => (
                      <tr key={tx.id}>
                        <td>
                          <StatusBadge status={tx.status} />
                        </td>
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
                        <td>{formatDateTime(tx.returned_at || tx.issued_at)}</td>
                        <td>{tx.comment || <span className="muted">—</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
