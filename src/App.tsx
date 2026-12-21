import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { SwapPage } from "./pages/SwapPage";
import { LiquidityPage } from "./pages/LiquidityPage";
import { PoolOverviewPage } from "./pages/PoolOverviewPage";
import { PoolPage } from "./pages/PoolPage";
import { NotFoundPage } from "./pages/NotFoundPage";

export default function App() {
  return (
    <BrowserRouter>
      <Layout>
        <Routes>
          <Route path="/" element={<SwapPage />} />
          <Route path="/liquidity" element={<LiquidityPage />} />
          <Route path="/pool" element={<PoolOverviewPage />} />
          <Route path="/pool/:poolAddress" element={<PoolPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Layout>
    </BrowserRouter>
  );
}