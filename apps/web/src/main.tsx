import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, Routes, Route } from 'react-router-dom';
import './styles.css';
import { HomePage } from './pages/HomePage';
import { StorePage } from './pages/StorePage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AccountPage } from './pages/AccountPage';
import { OrdersPage } from './pages/OrdersPage';
import { OrderDetailPage } from './pages/OrderDetailPage';
import { InputPage } from './pages/InputPage';
import { LicenseManagerDocsPage } from './pages/LicenseManagerDocsPage';
import { ReleaseHubDocsPage } from './pages/ReleaseHubDocsPage';
import { ReleaseHubConsolePage } from './pages/ReleaseHubConsolePage';
import { StatusPage } from './pages/StatusPage';
import { WhatsAppSetupPage } from './pages/WhatsAppSetupPage';
import { LxPayPortal } from './pages/LxPayPortal';
import { LxPayDocsPage } from './pages/LxPayDocsPage';
import { OtpPortal } from './pages/OtpPortal';
import { OtpDocsPage } from './pages/OtpDocsPage';
import { OtpGuidePage } from './pages/OtpGuidePage';
import { OrganizationsPage } from './pages/OrganizationsPage';
import { PerseroanPage } from './pages/PerseroanPage';
import { FaqPage } from './pages/FaqPage';
import { CookiePolicyPage, PrivacyPolicyPage, RefundPolicyPage, TermsPage } from './pages/LegalPages';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/store" element={<StorePage />} />
        <Route path="/products" element={<Navigate to="/store" replace />} />
        <Route path="/products/:slug" element={<ProductDetailPage />} />
        <Route path="/productkey/:token" element={<ProductDetailPage guestMode />} />
        <Route path="/checkout" element={<Navigate to="/store" replace />} />
        <Route path="/account" element={<AccountPage />} />
        <Route path="/organizations" element={<OrganizationsPage />} />
        <Route path="/perseroan" element={<PerseroanPage />} />
        <Route path="/kebijakan-privasi" element={<PrivacyPolicyPage />} />
        <Route path="/syarat-ketentuan" element={<TermsPage />} />
        <Route path="/kebijakan-pengembalian" element={<RefundPolicyPage />} />
        <Route path="/kebijakan-cookie" element={<CookiePolicyPage />} />
        <Route path="/orders" element={<OrdersPage />} />
        <Route path="/orders/:id" element={<OrderDetailPage />} />
        <Route path="/admin" element={<AdminDashboardPage />} />
        <Route path="/input" element={<InputPage />} />
        <Route path="/docs/license-manager" element={<LicenseManagerDocsPage />} />
        <Route path="/docs/releasehub" element={<ReleaseHubDocsPage />} />
        <Route path="/docs/otp" element={<OtpDocsPage />} />
        <Route path="/docs/otp/panduan" element={<OtpGuidePage />} />
        <Route path="/docs" element={<Navigate to="/docs/license-manager" replace />} />
        <Route path="/docs/lxpay" element={<LxPayDocsPage />} />
        <Route path="/console/releasehub" element={<ReleaseHubConsolePage />} />
        <Route path="/status" element={<StatusPage />} />
        <Route path="/faq" element={<FaqPage />} />
        <Route path="/whatsapp-setup" element={<WhatsAppSetupPage />} />
        <Route path="/lxpay" element={<LxPayPortal />} />
        <Route path="/console/otp" element={<OtpPortal />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  </React.StrictMode>,
);
