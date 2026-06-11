// Цветной бейдж для статусов (ключей, транзакций, ролей и т.п.).
const LABELS = {
  // key.status
  in_storage: "На хранении",
  issued: "Выдан",
  lost: "Утерян",
  decommissioned: "Списан",
  // transaction.status
  active: "Активна",
  returned: "Возвращён",
  overdue: "Просрочен",
  // user.role
  admin: "Администратор",
  security: "Служба безопасности",
  employee: "Сотрудник",
};

export default function StatusBadge({ status }) {
  if (!status) return null;
  return (
    <span className={`badge badge-${status}`}>{LABELS[status] || status}</span>
  );
}
