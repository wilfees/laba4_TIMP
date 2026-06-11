# Backend — Лабораторная работа №4

Система учёта ключей от служебных помещений здания.

## API

- Все endpoints имеют префикс **`/api`**
- Swagger UI: **`/docs`**
- ReDoc: **`/redoc`**
- Health check: **`GET /api/health`**

## Переменные окружения

Скопируй `.env.example` в `.env` и при необходимости измени значения:

```bash
cp .env.example .env
```

| Переменная | Описание |
|------------|----------|
| `DATABASE_URL` | Строка подключения к PostgreSQL |
| `JWT_SECRET` | Секрет для подписи JWT |
| `JWT_ALGORITHM` | Алгоритм JWT (по умолчанию `HS256`) |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Время жизни access token в минутах |
| `CORS_ORIGINS` | Origins через запятую для CORS |
| `ENVIRONMENT` | `development` или `production` |

Если `CORS_ORIGINS` не задан и `ENVIRONMENT=development`, используются dev-default origins:
`http://localhost:5173`, `http://127.0.0.1:5173`, `http://localhost`, `https://localhost`.

В production CORS не подставляется автоматически — задай `CORS_ORIGINS` явно.

## Запуск dev-режима

### Вариант 1: Docker Compose (backend + PostgreSQL)

Из корня репозитория:

```bash
docker compose -f docker-compose.dev.yml up --build
```

Backend: `http://127.0.0.1:8000`  
PostgreSQL: `localhost:5432`

### Вариант 2: Локально (нужен запущенный PostgreSQL)

```bash
cd backend
pip install -r requirements.txt
cp .env.example .env
# Укажи пароль в DATABASE_URL, например:
# postgresql+psycopg2://key_control_user:key_control_password@localhost:5432/key_control_db

uvicorn app.main:app --reload --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips="*"
```

## Seed тестовых данных

После первого запуска (когда БД доступна):

```bash
cd backend
python -m app.seed
```

Команда **идемпотентна** — повторный запуск не создаёт дубликаты.  
Пароли сохраняются только как bcrypt-хеш.

### Тестовые пользователи (из seed)

| Email | Username | Password | Role |
|-------|----------|----------|------|
| admin@example.com | admin | admin123 | admin |
| security@example.com | security | security123 | security |
| employee@example.com | employee | employee123 | employee |

## Аутентификация

### JSON login (для frontend)

`POST /api/auth/login` принимает JSON:

```json
{
  "username": "admin",
  "password": "admin123"
}
```

Ответ:

```json
{
  "access_token": "...",
  "token_type": "bearer"
}
```

Для защищённых endpoints передавай заголовок: `Authorization: Bearer <token>`.

### OAuth2 form login (для Swagger)

`POST /api/auth/token` принимает form-data (`username`, `password`) — совместим с кнопкой **Authorize** в `/docs`.

### Регистрация

`POST /api/auth/register` — публичная регистрация, **всегда создаёт пользователя с ролью `employee`**.  
Роли `admin` и `security` создаются только через `seed.py`.

Тело запроса:

```json
{
  "email": "user@example.com",
  "username": "newuser",
  "password": "secret12"
}
```

## Пагинация

List endpoints принимают query-параметры **`skip`** и **`limit`** (не `page`/`size`).

Пример: `GET /api/employees?skip=0&limit=20`

## Проверка работоспособности

```bash
# Health
curl http://127.0.0.1:8000/api/health

# Login (JSON)
curl -X POST http://127.0.0.1:8000/api/auth/login \
  -H "Content-Type: application/json" \
  -d "{\"username\":\"admin\",\"password\":\"admin123\"}"

# Me (подставь token из login)
curl http://127.0.0.1:8000/api/auth/me \
  -H "Authorization: Bearer <token>"
```

## Обслуживание данных (dev): исправление «зависших» выданных ключей

Ключ может стать `issued` только через `POST /api/keys/{id}/issue` (создаётся активная
`KeyTransaction`). Если в тестовой БД остались ключи со статусом `issued`, у которых нет
активной транзакции (orphan issued keys) — например, после старого бага, когда статус можно
было выставить вручную, — их можно безопасно вернуть на хранение.

> Команда **не удаляет** ключи и **не трогает** журнал операций — только чинит статус.

Сначала посмотреть, какие ключи затронуты:

```sql
SELECT k.id, k.inventory_number, k.status
FROM keys k
WHERE k.status = 'issued'
  AND NOT EXISTS (
    SELECT 1 FROM key_transactions t
    WHERE t.key_id = k.id AND t.status = 'active'
  );
```

Исправить (вернуть на хранение только «осиротевшие» выданные ключи):

```sql
UPDATE keys k
SET status = 'in_storage'
WHERE k.status = 'issued'
  AND NOT EXISTS (
    SELECT 1 FROM key_transactions t
    WHERE t.key_id = k.id AND t.status = 'active'
  );
```

Ключи с реальной активной выдачей (есть активная `KeyTransaction`) условие не затрагивает —
они останутся `issued`.

## Nginx

Backend готов к работе за reverse proxy: все API routes под `/api`, uvicorn запускается с `--proxy-headers`, используется `ProxyHeadersMiddleware` и учёт `X-Forwarded-For` в audit log.
