# Система учёта ключей от служебных помещений здания

Лабораторная работа №4. Backend — FastAPI, frontend — React + Vite, БД — PostgreSQL.
Подробности по backend: [`backend/README.md`](backend/README.md). Контракт API:
[`docs/API_CONTRACT.md`](docs/API_CONTRACT.md).

## Назначение и предметная область

Веб-приложение для **учёта ключей от служебных помещений здания**: справочник помещений,
сотрудников и физических ключей, выдача ключей сотрудникам и их возврат, история всех
операций и журнал аудита действий пользователей. Предметная область — служба безопасности
/ административно-хозяйственная часть организации, где требуется контролировать, кто и какой
ключ держит «на руках».

## Стек технологий

| Слой | Технологии |
|------|-----------|
| Backend | Python 3.12, FastAPI, SQLAlchemy, Pydantic v2, JWT (python-jose), passlib[bcrypt] |
| Frontend | React 18, React Router 6, Vite 5, Axios (без тяжёлых UI-библиотек) |
| БД | PostgreSQL 16 |
| Инфраструктура | Docker, Docker Compose, Nginx 1.27 (reverse proxy + HTTPS) |

## Роли пользователей

| Роль | Доступ |
|------|--------|
| **admin** | Полный доступ: CRUD сотрудников/помещений/ключей, выдача/возврат, транзакции, audit-log |
| **security** | Просмотр сотрудников/помещений/ключей/транзакций, выдача и возврат ключей. Без CRUD и без audit-log |
| **employee** | Только `dashboard` (информационный) и `profile`. К спискам employees/rooms/keys/transactions — 403 |

Публичная регистрация (`/auth/register`) всегда создаёт пользователя с ролью `employee`.
Роли `admin`/`security` заводятся только через `seed.py`.

> **О роли `employee`.** Публичная регистрация создаёт учётную запись (`user`) с ролью
> `employee`, но **не** создаёт запись в справочнике `employees` — это разные сущности.
> Такая учётная запись используется для демонстрации аутентификации и ограниченного доступа:
> ей доступны личный кабинет и профиль, а операции с ключами выполняют admin/security.
> Справочник сотрудников ведётся отдельно администратором.

## Основные функции

- Аутентификация по JWT (Bearer), вход по username **или** email.
- CRUD справочников: сотрудники, помещения (с уровнем доступа и ответственным), ключи.
- Бизнес-операции с ключами: **выдача** (создаёт транзакцию) и **возврат** (закрывает её).
- Ключ нельзя создать/перевести в статус `issued` вручную — только через выдачу.
- Журнал операций (история выдач/возвратов) и «ключи на руках».
- Журнал аудита действий (только admin).
- Дашборд: статистика, ключи на руках, последние операции.
- Разграничение доступа на frontend (Navbar/ProtectedRoute) и backend (`require_roles`).

## Основные API endpoints (префикс `/api`)

| Метод | Путь | Назначение | Роли |
|-------|------|-----------|------|
| GET | `/health` | Health check | — |
| POST | `/auth/login` | JSON-вход → `access_token` | — |
| POST | `/auth/register` | Регистрация (всегда `employee`) | — |
| GET | `/auth/me` | Текущий пользователь | любая |
| GET/POST/PUT/DELETE | `/employees` `/employees/{id}` | CRUD сотрудников | GET: admin/security · CUD: admin |
| GET/POST/PUT/DELETE | `/rooms` `/rooms/{id}` | CRUD помещений | GET: admin/security · CUD: admin |
| GET/POST/PUT/DELETE | `/keys` `/keys/{id}` | CRUD ключей | GET: admin/security · CUD: admin |
| POST | `/keys/{id}/issue` | Выдать ключ (создать транзакцию) | admin/security |
| POST | `/keys/{id}/return` | Вернуть ключ (закрыть транзакцию) | admin/security |
| GET | `/transactions`, `/transactions/current-issued` | Журнал / ключи на руках | admin/security |
| GET | `/audit-log` | Журнал аудита | admin |

Списки используют пагинацию **`skip`/`limit`** (не `page`/`size`). `/api/users` намеренно не реализован.

---

## Dev-режим (разработка)

БД и backend — в Docker, frontend — через Vite dev server с hot-reload.

```bash
# 1. БД + backend (backend опубликован на :8000, БД на :5432)
docker compose -f docker-compose.dev.yml up --build

# 2. Seed тестовых данных (в отдельном терминале, когда БД поднялась)
cd backend && python -m app.seed

# 3. Frontend dev server
cd frontend
npm install
npm run dev          # http://localhost:5173 (Vite проксирует /api -> backend:8000)
```

Открыть: **http://localhost:5173**. Swagger: **http://localhost:8000/docs**.

---

## Production-like режим (Docker Compose + Nginx + HTTPS)

Один Nginx отдаёт собранный React и проксирует `/api/` на backend. Наружу публикуются
**только порты 80 и 443**; backend и PostgreSQL доступны лишь внутри docker-сети.

### 1. Сгенерировать self-signed сертификаты (один раз)

```bash
./nginx/generate-dev-certs.sh
```

**Windows** (если bash-скрипт не запускается — например, нет Git Bash/WSL), создайте
сертификаты вручную через openssl:

```powershell
mkdir nginx\certs
openssl req -x509 -nodes -newkey rsa:2048 `
  -keyout nginx\certs\localhost.key `
  -out nginx\certs\localhost.crt `
  -days 365 `
  -subj "/CN=localhost" `
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"
```

### 2. Собрать и запустить

```bash
docker compose build
docker compose up            # добавьте -d для фонового режима
```

### 3. Seed тестовых данных (один раз, после старта)

```bash
docker compose exec backend python -m app.seed
```

### Адреса

| Что | URL |
|-----|-----|
| Frontend | **https://localhost** |
| API health | **https://localhost/api/health** |
| Swagger UI | **https://localhost/docs** |

Браузер покажет предупреждение из-за self-signed сертификата — это ожидаемо
(«Дополнительно → Перейти на localhost»). HTTP (`http://localhost`) автоматически
редиректит на HTTPS.

### Проверка входа через Nginx

1. Открыть **https://localhost**, принять предупреждение о сертификате.
2. Войти: **admin@example.com / admin123** → попадаете на дашборд (роль admin видит все
   разделы). Запросы идут на `https://localhost/api/...` через Nginx → backend.

Проверка API напрямую через прокси:

```bash
# -k: не проверять self-signed сертификат
curl -k https://localhost/api/health

curl -k -X POST https://localhost/api/auth/login \
  -H "Content-Type: application/json" \
  -d "{\"username\":\"admin\",\"password\":\"admin123\"}"
```

### Тестовые пользователи (seed)

| Email | Password | Роль |
|-------|----------|------|
| admin@example.com | admin123 | admin |
| security@example.com | security123 | security |
| employee@example.com | employee123 | employee |

---

## Структура запуска

| Файл | Назначение |
|------|------------|
| `docker-compose.dev.yml` | Dev: db + backend (frontend отдельно через `npm run dev`) |
| `docker-compose.yml` | Production-like: db + backend + nginx (HTTPS) |
| `nginx/Dockerfile` | Multi-stage: сборка React + раздача через Nginx |
| `nginx/nginx.conf` | HTTP→HTTPS, статика SPA, прокси `/api`, `/docs`, `/openapi.json` |
| `nginx/generate-dev-certs.sh` | Генерация self-signed сертификата |

---

## Сценарии проверки

Полный список ручных проверок и скриншотов:
[`docs/SCREENSHOTS_CHECKLIST.md`](docs/SCREENSHOTS_CHECKLIST.md).
Итоговое соответствие требованиям ЛР4: [`docs/FINAL_CHECKLIST.md`](docs/FINAL_CHECKLIST.md).

Базовый сквозной сценарий (под `admin`):
1. Войти `admin@example.com / admin123`.
2. Создать сотрудника → создать помещение → создать ключ (создаётся «На хранении»).
3. Выдать ключ сотруднику → статус «Выдан», в журнале появляется активная операция.
4. Вернуть ключ → статус снова «На хранении», операция «Возвращён».
5. Открыть audit-log (виден только admin); под `security` audit-log недоступен (403).

## Меры безопасности

- Пароли хранятся только как **bcrypt-хеш** (`passlib[bcrypt]`), в API не возвращаются.
- Аутентификация по **JWT** (HS256), секрет — в `JWT_SECRET` (env, не в коде).
- Авторизация по ролям на backend (`require_roles`) — клиентских проверок недостаточно.
- Защищённые endpoints без токена → **401**, при нехватке прав → **403**.
- Nginx терминирует **HTTPS**; backend и PostgreSQL наружу не публикуются (только внутри docker-сети).
- Секреты и сертификаты в git не коммитятся (см. `.gitignore`: `.env`, `frontend/.env`,
  `nginx/certs/*.key`, `*.crt`). Приватные ключи не публикуются.
- `client_max_body_size 10m` ограничивает размер запроса на уровне Nginx.

## Ограничения учебной версии

- **`GET /api/transactions/my`** возвращает пустой массив — связь User ↔ Employee не реализована.
- **Управления пользователями нет** (`/api/users` отключён) — роли admin/security только через seed/БД.
- Публичная регистрация создаёт только `employee` — admin/security через UI не завести.
- **Self-signed сертификаты** — для учебного HTTPS; для прод нужен Let's Encrypt / корпоративный CA.
- JWT без refresh-токена и logout на стороне сервера; нет восстановления пароля.
- Значения секретов в compose (`change-this-secret-in-production`) — демонстрационные.
