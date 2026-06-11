import { Outlet } from "react-router-dom";
import Navbar from "./Navbar";

// Общий каркас для защищённых страниц: навбар + контент.
export default function Layout() {
  return (
    <div className="app-layout">
      <Navbar />
      <main className="app-content">
        <Outlet />
      </main>
    </div>
  );
}
