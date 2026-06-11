# API Contract — Key Control System

Документ описывает **фактически реализованное** REST API backend для React frontend.  
Лабораторная работа №4: «Система учёта ключей от служебных помещений здания».

Все пути ниже указаны **относительно базового URL API** (префикс `/api`).

---

## 1. Base URL

### Production / Nginx

```
/api
```

Frontend обращается к API через reverse proxy по относительному пути `/api`.

### Development

```
http://localhost:8000/api
```

### Рекомендуемая настройка frontend (Vite)

```javascript
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "/api";
```

| Окружение | Пример `VITE_API_BASE_URL` |
|-----------|----------------------------|
| Dev (Vite proxy) | не задавать — используется `/api` |
| Dev (прямой вызов backend) | `http://localhost:8000/api` |
| Production (Nginx) | не задавать — используется `/api` |

**Content-Type:** для JSON-запросов — `application/json`.  
**Даты/время:** ISO 8601 (например, `2026-06-10T12:00:00Z`).

---

## 2. Авторизация

### Login (основной способ для frontend)

| | |
|---|---|
| **Endpoint** | `POST /auth/login` |
| **Bearer token** | Не требуется |
| **Content-Type** | `application/json` |

**Request body:**

```json
{
  "username": "admin",
  "password": "admin123"
}
```

**Поля:**

| Поле | Тип | Обязательно | Описание |
|------|-----|-------------|----------|
| `username` | string (3–255) | да* | Логин пользователя |
| `email` | string (3–255) | да* | Альтернативное имя поля (см. ниже) |
| `password` | string (min 6) | да | Пароль |

\* В JSON можно передать **либо** `"username"`, **либо** `"email"` — backend принимает оба имени поля (`AliasChoices`). Значение ищется и по `users.username`, и по `users.email`.

**Пример входа по email:**

```json
{
  "email": "admin@example.com",
  "password": "admin123"
}
```

**Response `200 OK`:**

```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "token_type": "bearer"
}
```

**Хранение token на frontend:**

- сохранять `access_token` (например, `localStorage`, `sessionStorage` или in-memory store);
- при каждом защищённом запросе передавать заголовок:

```
Authorization: Bearer <access_token>
```

**JWT payload (для справки, декодируется на backend):** `sub` (username), `user_id`, `role`, `exp`.

### OAuth2 form login (Swagger)

| | |
|---|---|
| **Endpoint** | `POST /auth/token` |
| **Content-Type** | `application/x-www-form-urlencoded` |
| **Назначение** | Кнопка **Authorize** в Swagger UI (`/docs`), не основной способ для React |

**Form fields:** `username`, `password` (OAuth2PasswordRequestForm).

**Response:** тот же объект `Token`, что и у `/auth/login`.

### Ошибки login

| Статус | `detail` |
|--------|----------|
| 401 | `"Invalid authentication credentials"` |
| 403 | `"User is inactive"` |
| 422 | Ошибки валидации Pydantic |

---

## 3. Регистрация

| | |
|---|---|
| **Endpoint** | `POST /auth/register` |
| **Bearer token** | Не требуется |
| **Content-Type** | `application/json` |

**Request body:**

```json
{
  "email": "user@example.com",
  "username": "newuser",
  "password": "secret12"
}
```

| Поле | Тип | Обязательно | Описание |
|------|-----|-------------|----------|
| `email` | email | да | Email пользователя |
| `username` | string (3–100) | да | Уникальный логин |
| `password` | string (min 6) | да | Пароль |

**Важно:**

- Поле `role` **не принимается** — публичная регистрация **всегда** создаёт пользователя с `role: "employee"`.
- Роли `admin` и `security` создаются только через `seed.py` (или напрямую в БД).
- `/auth/register` создаёт **только запись `user`** (учётную запись для входа) и **не создаёт**
  запись в справочнике `employees` — это разные сущности, связь User ↔ Employee не реализована.
- Роль `employee` используется для **демонстрации ограниченного доступа**: такой пользователь
  получает 403 на списки employees/rooms/keys/transactions и audit-log; ему доступны
  `GET /auth/me` и информационный личный кабинет на frontend.

**Response `201 Created`:** объект `UserRead` (см. раздел Auth → `/auth/me`).

**Ошибки:**

| Статус | `detail` |
|--------|----------|
| 409 | `"User with such email or username already exists"` |
| 422 | Ошибки валидации |

---

## 4. Роли

| Роль | Доступ |
|------|--------|
| **admin** | Полный доступ ко всем endpoints (обходит проверку `require_roles`). CRUD employees/rooms/keys, просмотр transactions, audit-log. |
| **security** | Просмотр employees, rooms, keys, transactions; выдача и возврат ключей (`issue`/`return`). Нет CRUD employees/rooms/keys. Нет audit-log. |
| **employee** | `GET /auth/me`, `GET /transactions/my` (пока пустой список). Нет доступа к employees/rooms/keys/transactions list (403). |

**Правило backend:** `require_roles("security")` пропускает `admin` и `security`.  
`require_roles("admin")` — только `admin`.  
`require_roles("employee")` — `admin` и `employee`.

---

## 5. Общий формат ошибок

### HTTP-ошибки приложения

```json
{
  "detail": "Human-readable message"
}
```

### Ошибки валидации (`422 Unprocessable Entity`)

FastAPI/Pydantic возвращает массив:

```json
{
  "detail": [
    {
      "type": "string_too_short",
      "loc": ["body", "password"],
      "msg": "String should have at least 6 characters",
      "input": "123"
    }
  ]
}
```

### Типовые HTTP-статусы

| Код | Когда |
|-----|-------|
| **200** | Успешное чтение / обновление / операция |
| **201** | Успешное создание (register, CRUD create, issue key) |
| **204** | Успешное удаление (тело ответа пустое) |
| **400** | Бизнес-ошибка (неверные данные, ключ недоступен и т.д.) |
| **401** | Нет token, невалидный token, неверный login/password |
| **403** | Недостаточно прав или неактивный пользователь |
| **404** | Сущность не найдена |
| **409** | Конфликт (дубликат username/email, inventory_number) |
| **422** | Ошибка валидации request body / query |

---

## 6. Endpoints

Обозначения:

- **Auth:** Bearer — требуется заголовок `Authorization: Bearer <token>`
- **Роли:** фактические роли с учётом admin bypass

### Общие типы ответов

#### `UserRead`

```json
{
  "id": 1,
  "email": "admin@example.com",
  "username": "admin",
  "role": "admin",
  "is_active": true,
  "created_at": "2026-06-10T10:00:00Z"
}
```

#### `PaginatedResponse<T>`

```json
{
  "items": [ /* ... */ ],
  "total": 42,
  "page": 1,
  "size": 20
}
```

> `page` и `size` — **поля ответа**, вычисляются backend из `skip`/`limit`.  
> Query-параметры `page`/`size` **не поддерживаются**.

#### `EmployeeRead`

```json
{
  "id": 1,
  "full_name": "Иванов Иван Иванович",
  "position": "инженер",
  "department": "технический отдел",
  "phone": null,
  "email": null,
  "is_active": true,
  "created_at": "2026-06-10T10:00:00Z"
}
```

#### `RoomRead`

```json
{
  "id": 1,
  "building": "Главный корпус",
  "floor": 1,
  "room_number": "101",
  "room_name": "Кабинет службы безопасности",
  "room_type": "office",
  "security_level": "high",
  "responsible_employee_id": 2
}
```

#### `KeyRead`

```json
{
  "id": 1,
  "inventory_number": "KEY-001",
  "room_id": 1,
  "key_label": "KEY-001",
  "status": "in_storage",
  "created_at": "2026-06-10T10:00:00Z"
}
```

#### `KeyTransactionRead`

```json
{
  "id": 1,
  "key_id": 1,
  "employee_id": 1,
  "issued_by_user_id": 2,
  "returned_to_user_id": null,
  "issued_at": "2026-06-10T11:00:00Z",
  "due_at": null,
  "returned_at": null,
  "status": "active",
  "comment": null
}
```

#### `AuditLogRead`

```json
{
  "id": 1,
  "user_id": 1,
  "action": "KEY_ISSUED",
  "entity_type": "key_transaction",
  "entity_id": 5,
  "ip_address": "127.0.0.1",
  "created_at": "2026-06-10T11:00:00Z"
}
```

---

### Auth

#### `POST /auth/register`

| | |
|---|---|
| **Назначение** | Публичная регистрация (роль всегда `employee`) |
| **Bearer** | Нет |
| **Body** | `{ email, username, password }` |
| **Response** | `201` → `UserRead` |
| **Ошибки** | 409, 422 |

#### `POST /auth/login`

| | |
|---|---|
| **Назначение** | JSON-авторизация для frontend |
| **Bearer** | Нет |
| **Body** | `{ username, password }` или `{ email, password }` |
| **Response** | `200` → `Token` |
| **Ошибки** | 401, 403, 422 |

#### `POST /auth/token`

| | |
|---|---|
| **Назначение** | OAuth2 form login для Swagger |
| **Bearer** | Нет |
| **Body** | form: `username`, `password` |
| **Response** | `200` → `Token` |
| **Ошибки** | 401, 403, 422 |

#### `GET /auth/me`

| | |
|---|---|
| **Назначение** | Текущий пользователь |
| **Bearer** | Да |
| **Роли** | Любая активная (`admin`, `security`, `employee`) |
| **Response** | `200` → `UserRead` |
| **Ошибки** | 401, 403 |

---

### Employees

#### `GET /employees`

| | |
|---|---|
| **Назначение** | Список сотрудников |
| **Bearer** | Да |
| **Роли** | `admin`, `security` |
| **Query** | `search?`, `is_active?`, `skip=0`, `limit=100` |
| **Response** | `200` → `PaginatedResponse<EmployeeRead>` |
| **Ошибки** | 401, 403 |

`search` — поиск по `full_name`, `department`, `position` (ILIKE).

#### `GET /employees/{id}`

| | |
|---|---|
| **Назначение** | Один сотрудник |
| **Bearer** | Да |
| **Роли** | `admin`, `security` |
| **Response** | `200` → `EmployeeRead` |
| **Ошибки** | 401, 403, 404 |

#### `POST /employees`

| | |
|---|---|
| **Назначение** | Создание сотрудника |
| **Bearer** | Да |
| **Роли** | `admin` |
| **Body** | `EmployeeCreate` |

```json
{
  "full_name": "Иванов Иван Иванович",
  "position": "инженер",
  "department": "технический отдел",
  "phone": "+79990001122",
  "email": "ivanov@example.com",
  "is_active": true
}
```

| **Response** | `201` → `EmployeeRead` |
| **Ошибки** | 401, 403, 422 |

#### `PUT /employees/{id}`

| | |
|---|---|
| **Назначение** | Обновление сотрудника (partial update) |
| **Bearer** | Да |
| **Роли** | `admin` |
| **Body** | `EmployeeUpdate` — все поля опциональны |
| **Response** | `200` → `EmployeeRead` |
| **Ошибки** | 401, 403, 404, 422 |

#### `DELETE /employees/{id}`

| | |
|---|---|
| **Назначение** | Удаление сотрудника |
| **Bearer** | Да |
| **Роли** | `admin` |
| **Response** | `204` (пустое тело) |
| **Ошибки** | 401, 403, 404 |

---

### Rooms

#### `GET /rooms`

| | |
|---|---|
| **Назначение** | Список помещений |
| **Bearer** | Да |
| **Роли** | `admin`, `security` |
| **Query** | `building?`, `floor?`, `security_level?`, `search?`, `skip=0`, `limit=100` |
| **Response** | `200` → `PaginatedResponse<RoomRead>` |
| **Ошибки** | 401, 403 |

`search` — по `room_number`, `room_name`.

#### `GET /rooms/{id}`

| | |
|---|---|
| **Bearer** | Да |
| **Роли** | `admin`, `security` |
| **Response** | `200` → `RoomRead` |
| **Ошибки** | 401, 403, 404 |

#### `POST /rooms`

| | |
|---|---|
| **Bearer** | Да |
| **Роли** | `admin` |
| **Body** | `RoomCreate` |

```json
{
  "building": "Главный корпус",
  "floor": 1,
  "room_number": "101",
  "room_name": "Кабинет службы безопасности",
  "room_type": "office",
  "security_level": "high",
  "responsible_employee_id": 2
}
```

| **Response** | `201` → `RoomRead` |
| **Ошибки** | 400 (`Responsible employee not found`), 401, 403, 422 |

#### `PUT /rooms/{id}`

| | |
|---|---|
| **Bearer** | Да |
| **Роли** | `admin` |
| **Body** | `RoomUpdate` — partial |
| **Response** | `200` → `RoomRead` |
| **Ошибки** | 400, 401, 403, 404, 422 |

#### `DELETE /rooms/{id}`

| | |
|---|---|
| **Bearer** | Да |
| **Роли** | `admin` |
| **Response** | `204` |
| **Ошибки** | 400 (`Cannot delete room because it has linked keys`), 401, 403, 404 |

---

### Keys

#### `GET /keys`

| | |
|---|---|
| **Bearer** | Да |
| **Роли** | `admin`, `security` |
| **Query** | `status?`, `room_id?`, `inventory_number?`, `skip=0`, `limit=100` |
| **Response** | `200` → `PaginatedResponse<KeyRead>` |
| **Ошибки** | 401, 403 |

#### `GET /keys/{id}`

| | |
|---|---|
| **Bearer** | Да |
| **Роли** | `admin`, `security` |
| **Response** | `200` → `KeyRead` |
| **Ошибки** | 401, 403, 404 |

#### `POST /keys`

| | |
|---|---|
| **Bearer** | Да |
| **Роли** | `admin` |
| **Body** | `KeyCreate` |

```json
{
  "inventory_number": "KEY-001",
  "room_id": 1,
  "key_label": "KEY-001",
  "status": "in_storage"
}
```

| **Response** | `201` → `KeyRead` |
| **Ошибки** | 400 (`Room not found`), 401, 403, 409, 422 |

#### `PUT /keys/{id}`

| | |
|---|---|
| **Bearer** | Да |
| **Роли** | `admin` |
| **Body** | `KeyUpdate` — partial |
| **Response** | `200` → `KeyRead` |
| **Ошибки** | 400, 401, 403, 404, 409, 422 |

#### `DELETE /keys/{id}`

| | |
|---|---|
| **Bearer** | Да |
| **Роли** | `admin` |
| **Response** | `204` |
| **Ошибки** | 400 (`Cannot delete a key that is currently issued`), 401, 403, 404 |

#### `POST /keys/{id}/issue`

| | |
|---|---|
| **Назначение** | Выдача ключа сотруднику |
| **Bearer** | Да |
| **Роли** | `admin`, `security` |
| **Body** | `KeyIssueRequest` |

```json
{
  "employee_id": 1,
  "due_at": "2026-06-15T18:00:00Z",
  "comment": "Временный доступ"
}
```

| **Response** | `201` → `KeyTransactionRead` |
| **Ошибки** | 400 (`Employee not found or inactive`, `Key is not available for issue`), 401, 403, 404 |

После успешной выдачи: `key.status` → `"issued"`, создаётся transaction со `status: "active"`.

#### `POST /keys/{id}/return`

| | |
|---|---|
| **Назначение** | Возврат ключа |
| **Bearer** | Да |
| **Роли** | `admin`, `security` |
| **Body** | `KeyReturnRequest` |

```json
{
  "comment": "Ключ возвращён"
}
```

| **Response** | `200` → `KeyTransactionRead` |
| **Ошибки** | 400 (`No active transaction for this key`), 401, 403, 404 |

После успешного возврата: `key.status` → `"in_storage"`, transaction → `"returned"`.

---

### Transactions

#### `GET /transactions`

| | |
|---|---|
| **Назначение** | История операций с ключами |
| **Bearer** | Да |
| **Роли** | `admin`, `security` |
| **Query** | `employee_id?`, `key_id?`, `status?`, `date_from?`, `date_to?`, `skip=0`, `limit=100` |
| **Response** | `200` → `PaginatedResponse<KeyTransactionRead>` |
| **Ошибки** | 401, 403 |

#### `GET /transactions/current-issued`

| | |
|---|---|
| **Назначение** | Все активные выдачи (`status = active`) |
| **Bearer** | Да |
| **Роли** | `admin`, `security` |
| **Query** | нет |
| **Response** | `200` → `KeyTransactionRead[]` (массив, без пагинации) |
| **Ошибки** | 401, 403 |

#### `GET /transactions/my`

| | |
|---|---|
| **Назначение** | «Мои» транзакции для role `employee` |
| **Bearer** | Да |
| **Роли** | `admin`, `employee` |
| **Response** | `200` → `KeyTransactionRead[]` — **всегда `[]`** (TODO на backend) |
| **Ошибки** | 401, 403 |

---

### Audit

#### `GET /audit-log`

| | |
|---|---|
| **Назначение** | Журнал аудита |
| **Bearer** | Да |
| **Роли** | `admin` |
| **Query** | `user_id?`, `action?`, `entity_type?`, `date_from?`, `date_to?`, `skip=0`, `limit=100` |
| **Response** | `200` → `PaginatedResponse<AuditLogRead>` |
| **Ошибки** | 401, 403 |

**Известные значения `action` (фильтр):**

`USER_REGISTERED`, `LOGIN_SUCCESS`, `LOGIN_FAILED`, `EMPLOYEE_CREATED`, `EMPLOYEE_UPDATED`, `EMPLOYEE_DELETED`, `ROOM_CREATED`, `ROOM_UPDATED`, `ROOM_DELETED`, `KEY_CREATED`, `KEY_UPDATED`, `KEY_DELETED`, `KEY_ISSUED`, `KEY_RETURNED`

---

### Служебный endpoint (не для UI, опционально)

#### `GET /health`

| | |
|---|---|
| **Bearer** | Нет |
| **Response** | `200` → `{ "status": "ok" }` |

---

## 7. Query-параметры списков

Frontend **обязан** использовать `skip` и `limit`. Параметры `page` / `size` в query **не поддерживаются**.

| Endpoint | Пагинация | Доп. фильтры |
|----------|-----------|--------------|
| `GET /employees` | `skip`, `limit` | `search`, `is_active` |
| `GET /rooms` | `skip`, `limit` | `building`, `floor`, `security_level`, `search` |
| `GET /keys` | `skip`, `limit` | `status`, `room_id`, `inventory_number` |
| `GET /transactions` | `skip`, `limit` | `employee_id`, `key_id`, `status`, `date_from`, `date_to` |
| `GET /audit-log` | `skip`, `limit` | `user_id`, `action`, `entity_type`, `date_from`, `date_to` |

**Defaults:** `skip=0`, `limit=100`.

**Примеры:**

```
GET /rooms?skip=0&limit=20
GET /employees?skip=0&limit=20&search=Иванов
GET /keys?skip=0&limit=20&status=in_storage
GET /transactions?skip=0&limit=20&status=active
GET /audit-log?skip=0&limit=50&action=KEY_ISSUED
```

**Вычисление страниц на frontend:**

```javascript
const skip = pageIndex * pageSize;
const limit = pageSize;
// total и page приходят в теле ответа
```

---

## 8. Справочники значений

### `user.role`

| Значение | Описание |
|----------|----------|
| `admin` | Администратор |
| `security` | Служба безопасности |
| `employee` | Сотрудник (публичная регистрация) |

### `key.status`

| Значение | Описание |
|----------|----------|
| `in_storage` | На хранении |
| `issued` | Выдан |
| `lost` | Утерян |
| `decommissioned` | Списан |

### `transaction.status`

| Значение | Описание |
|----------|----------|
| `active` | Активная выдача |
| `returned` | Возвращён |
| `overdue` | Просрочен (значение в схеме; автоматическая установка на backend не реализована) |
| `lost` | Утерян (значение в схеме) |

### `room.security_level`

| Значение | Описание |
|----------|----------|
| `low` | Низкий |
| `medium` | Средний |
| `high` | Высокий |

---

## 9. Какие endpoints нужны страницам frontend

| Страница | Endpoints |
|----------|-----------|
| **LoginPage** | `POST /auth/login` |
| **RegisterPage** | `POST /auth/register` |
| **DashboardPage** | `GET /auth/me`, `GET /transactions/current-issued` (admin/security), `GET /keys?status=issued&limit=…` (admin/security) |
| **RoomsPage** | `GET /rooms`, `GET /rooms/{id}`, `POST /rooms`, `PUT /rooms/{id}`, `DELETE /rooms/{id}` (CRUD — только admin) |
| **EmployeesPage** | `GET /employees`, `GET /employees/{id}`, `POST /employees`, `PUT /employees/{id}`, `DELETE /employees/{id}` (CRUD — только admin) |
| **KeysPage** | `GET /keys`, `GET /keys/{id}`, `POST /keys`, `PUT /keys/{id}`, `DELETE /keys/{id}`, `POST /keys/{id}/issue`, `POST /keys/{id}/return` |
| **TransactionsPage** | `GET /transactions`, `GET /transactions/current-issued` (admin/security); `GET /transactions/my` (employee — пока пусто) |
| **AuditLogPage** | `GET /audit-log` (только admin) |
| **ProfilePage** | `GET /auth/me` |

**Дополнительно для форм:**

- Выбор помещения при создании ключа: `GET /rooms`
- Выбор сотрудника при выдаче ключа: `GET /employees?is_active=true`
- Ответственный за помещение: `GET /employees`

---

## 10. Ограничения backend, которые должен учитывать frontend

1. **`GET /transactions/my` возвращает пустой массив `[]`** — связь User ↔ Employee не реализована; страницу «Мои ключи» для employee пока нельзя наполнить реальными данными.
2. **Users CRUD не реализован** — нет `/api/users`; управление пользователями только через seed/БД.
3. **Публичная регистрация всегда создаёт `employee`** — нельзя выбрать `admin` / `security` через UI регистрации.
4. **Пагинация только через `skip` / `limit`** — не отправлять `page` / `size` в query.
5. **Не ожидать `/api/users`** — router отключён.
6. **Role `employee` получает 403** на employees, rooms, keys, transactions (кроме `/transactions/my`).
7. **`password_hash` не возвращается** в API — только при login/register работа с паролем в plain text на клиенте.
8. **`GET /transactions/current-issued` без пагинации** — может вернуть большой массив; для dashboard использовать осознанно.
9. **Login для React:** `POST /auth/login` (JSON), не `/auth/token`.
10. **Тестовые пользователи (seed):** `admin/admin123`, `security/security123`, `employee/employee123`.

---

## 11. Вывод

### Backend готов к frontend-разработке: **да**

Основной контракт стабилен: auth, CRUD, issue/return, transactions, audit-log, роли, пагинация `skip`/`limit`, префикс `/api`.

### Какие endpoints отсутствуют

| Отсутствует | Комментарий |
|-------------|-------------|
| `/api/users` (CRUD) | Намеренно не реализован |
| `/api/transactions/my` (рабочая версия) | Endpoint есть, но возвращает `[]` |
| Refresh token / logout | Не реализованы (JWT без refresh) |
| Password reset | Не реализован |

### Ограничения для frontend

- Использовать `VITE_API_BASE_URL || "/api"`.
- Хранить и отправлять JWT как `Authorization: Bearer …`.
- Login — JSON на `/auth/login`; email допустим вместо username.
- Списки — только `skip`/`limit`.
- Скрывать admin/security UI для роли `employee`; скрывать audit-log для non-admin.
- Не строить Users management page.
- Страницу «Мои транзакции» для employee — заглушка или сообщение «скоро», пока backend не свяжет user с employee.
