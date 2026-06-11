// Простой блок для отображения сообщения об ошибке.
export default function ErrorMessage({ message }) {
  if (!message) return null;
  return <div className="error-message" role="alert">{message}</div>;
}
