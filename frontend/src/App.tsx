import { Routes, Route } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import AppShell, { AdminOnly, WritersOnly } from "@/components/AppShell";
import Login from "@/pages/Login";
import Dashboard from "@/pages/Dashboard";
import Materials from "@/pages/Materials";
import TransactionNew from "@/pages/TransactionNew";
import Transactions from "@/pages/Transactions";
import TransactionDetail from "@/pages/TransactionDetail";
import BinCardPage from "@/pages/BinCard";
import LabelStudio from "@/pages/LabelStudio";
import Documents from "@/pages/Documents";
import AuditLogPage from "@/pages/AuditLog";
import UsersPage from "@/pages/Users";
import SettingsPage from "@/pages/Settings";
import Profile from "@/pages/Profile";
import OpnameList from "@/pages/Opname";
import OpnameDetail from "@/pages/OpnameDetail";

// One <Route> per page in src/pages; BrowserRouter already wraps this in main.tsx.
export default function App() {
  return (
    <>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<AppShell />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/materials" element={<Materials />} />
          <Route path="/transactions/new" element={<WritersOnly><TransactionNew /></WritersOnly>} />
          <Route path="/transactions" element={<Transactions />} />
          <Route path="/transactions/:id" element={<TransactionDetail />} />
          <Route path="/bincard" element={<BinCardPage />} />
          <Route path="/bincard/:id" element={<BinCardPage />} />
          <Route path="/labels" element={<WritersOnly><LabelStudio /></WritersOnly>} />
          <Route path="/documents" element={<Documents />} />
          <Route path="/audit" element={<AuditLogPage />} />
          <Route path="/users" element={<AdminOnly><UsersPage /></AdminOnly>} />
          <Route path="/settings" element={<AdminOnly><SettingsPage /></AdminOnly>} />
          <Route path="/opname" element={<OpnameList />} />
          <Route path="/opname/:id" element={<OpnameDetail />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="*" element={<Dashboard />} />
        </Route>
      </Routes>
      <Toaster richColors position="bottom-right" />
    </>
  );
}
