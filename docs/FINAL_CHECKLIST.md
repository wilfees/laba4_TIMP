# Финальный чек-лист соответствия требованиям ЛР4

Проект: «Система учёта ключей от служебных помещений здания».
Статус проверки: пройдена сборка frontend, сборка `docker compose build`, а также
runtime-проверка стека через Nginx (health, login, /auth/me, 401/403, выдача/возврат).

| Требование ЛР4 | Реализовано | Где проверить |
|----------------|-------------|---------------|
| **REST API** | ✅ | FastAPI, префикс `/api`; роутеры `backend/app/routers/*`; Swagger `https://localhost/docs` |
| **PostgreSQL** | ✅ | `postgres:16` в обоих compose; `backend/app/database.py`, `DATABASE_URL` |
| **CRUD** | ✅ | Employees/Rooms/Keys — `POST/GET/PUT/DELETE`; UI-разделы и `routers/{employees,rooms,keys}.py` |
| **JWT** | ✅ | `backend/app/auth.py` (HS256), `dependencies.get_current_user`; `POST /api/auth/login` → `access_token` |
| **Роли (admin/security/employee)** | ✅ | `require_roles` в роутерах; `ProtectedRoute`/`Navbar` на frontend; проверено 403 employee→employees, security→audit-log |
| **SPA** | ✅ | React + React Router, `frontend/src`; Nginx `try_files … /index.html` |
| **Protected routes** | ✅ | `frontend/src/auth/ProtectedRoute.jsx`; неавторизованный → `/login` |
| **Обработка 401/403** | ✅ | Backend возвращает 401/403; axios-интерсептор чистит токен на 401; `ErrorMessage`. Проверено через curl (401/403) |
| **Хеширование паролей** | ✅ | bcrypt (`passlib[bcrypt]`), `auth.get_password_hash`; хеш не возвращается в API |
| **Журнал операций** | ✅ | `KeyTransaction`; `routers/transactions.py`; раздел «Транзакции» (все операции / ключи на руках) |
| **Audit-log** | ✅ | `routers/audit_log.py` (только admin); раздел «Журнал аудита»; `audit.log_action` на действиях |
| **Docker** | ✅ | `docker-compose.dev.yml`, `docker-compose.yml`, `backend/Dockerfile`, `nginx/Dockerfile`; `docker compose build` проходит |
| **Nginx** | ✅ | `nginx/nginx.conf` (HTTPS, прокси `/api`,`/docs`,`/openapi.json`); проверено `nginx -t` и runtime |
| **README** | ✅ | `README.md` (назначение, стек, роли, функции, endpoints, запуск, безопасность, ограничения) |
| **Swagger** | ✅ | `/docs` и `/openapi.json`; доступны напрямую и через Nginx (HTTP 200) |
| **Seed-данные** | ✅ | `backend/app/seed.py`: admin/security/employee + сотрудники/помещения/ключи; идемпотентно, самовосстанавливается |

## Дополнительно проверено (бизнес-логика ключей)

| Проверка | Результат |
|----------|-----------|
| Ключ нельзя создать со `status=issued` | ✅ создаётся `in_storage` |
| `status=issued` только через выдачу | ✅ `POST /keys/{id}/issue` |
| Выдача создаёт `KeyTransaction(active)` | ✅ |
| Возврат закрывает операцию (`returned`) и возвращает ключ в `in_storage` | ✅ |
| Пагинация `skip`/`limit` + фильтры | ✅ не ломают endpoints |

## Известные ограничения (не блокируют сдачу)

- `GET /api/transactions/my` → `[]` (связь User↔Employee не реализована).
- `/api/users` отключён намеренно (управление пользователями — через seed/БД).
- Self-signed сертификаты для HTTPS (учебные); демонстрационные секреты в compose.
- Несущественное предупреждение `passlib`/`bcrypt` (`module 'bcrypt' has no attribute '__about__'`)
  при сидинге — на хеширование/проверку пароля не влияет (вход работает).
