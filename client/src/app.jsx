import { useCallback, useEffect, useState } from "react";
import { Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { api, setCsrf } from "./api.js";
import {
  AccountsPage,
  CheckoutPage,
  ApplyPage,
  CoverPage,
  DiscountsPage,
  ForgotPage,
  InventoryPage,
  LandingPage,
  OrdersPage,
  PoliciesPage,
  PolicyPage,
  ProfilePage,
  RegisterPage,
  ShowroomPage,
  SignInPage,
  StatisticsPage,
  VehiclePage,
  WishlistPage,
} from "./pages.jsx";
import { DeskProvider, Shell } from "./ui.jsx";

export function App() {
  const navigate = useNavigate();
  const [desk, setDesk] = useState(null);
  const [bootError, setBootError] = useState("");
  const [notice, setNotice] = useState("");

  const reload = useCallback(async () => {
    const data = await api("/api/bootstrap");
    setCsrf(data.csrf);
    setDesk(data);
    return data;
  }, []);

  useEffect(() => {
    reload().catch((error) => setBootError(error.message));
  }, [reload]);

  async function signOut() {
    await api("/api/logout", { method: "POST", body: {} });
    setNotice("");
    await reload();
    navigate("/");
  }

  if (bootError) {
    return (
      <main className="wrap" id="main">
        <h1>The desk is not answering</h1>
        <p>{bootError}</p>
      </main>
    );
  }
  if (!desk) {
    return (
      <main className="wrap" id="main">
        <p>Opening the desk.</p>
      </main>
    );
  }

  const value = { desk, reload, notice, setNotice, signOut };
  return (
    <DeskProvider value={value}>
      <Shell>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/sign-in" element={<SignInPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot" element={<ForgotPage />} />
          <Route path="/showroom" element={<ShowroomPage />} />
          <Route path="/vehicles/:id" element={<VehiclePage />} />
          <Route path="/wishlist" element={<WishlistPage />} />
          <Route path="/checkout" element={<CheckoutPage />} />
          <Route path="/orders" element={<OrdersPage />} />
          <Route path="/cover" element={<CoverPage />} />
          <Route path="/cover/apply" element={<ApplyPage />} />
          <Route path="/policies/:id" element={<PolicyPage />} />
          <Route path="/policies" element={<PoliciesPage />} />
          <Route path="/inventory" element={<InventoryPage />} />
          <Route path="/discounts" element={<DiscountsPage />} />
          <Route path="/accounts" element={<AccountsPage />} />
          <Route path="/statistics" element={<StatisticsPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Shell>
    </DeskProvider>
  );
}
