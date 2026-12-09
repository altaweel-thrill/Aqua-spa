import Dashboard from "../dashboard";
import { mode } from "../../lib/admin";
import { today } from "../../lib/model";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <>
    <Dashboard initialDate={today()} requiresAuth={mode === "firebase"} />
    {children}
  </>;
}
