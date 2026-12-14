/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from "react";
import {
  Smartphone,
  Search,
  Filter,
  DollarSign,
  PhoneCall,
  MessageCircle,
  Building2,
  Package,
  ShoppingCart,
  TrendingUp,
  Receipt,
  FileSpreadsheet,
  AlertTriangle,
  CheckCircle,
  LogOut,
  Lock,
  Layers,
  ArrowRight,
  ShieldCheck,
  Zap,
  Info,
  Clock,
  Send,
  X,
  CreditCard,
  UserCheck,
} from "lucide-react";
import {
  apiFetch,
  getStoredToken,
  setStoredToken,
  removeStoredToken,
} from "./lib/api.ts";
import {
  Product,
  Brand,
  CompanySettings,
  User,
  DashboardKPIs,
} from "./types.ts";

export default function App() {
  // Navigation & View Mode
  const [activeTab, setActiveTab] = useState<
    "home" | "catalog" | "about" | "admin"
  >("home");
  const [adminTab, setAdminTab] = useState<
    | "dashboard"
    | "products"
    | "purchases"
    | "sales"
    | "payments"
    | "expenses"
    | "reports"
  >("dashboard");

  // Currency State (USD as base, SYP as secondary)
  const [selectedCurrency, setSelectedCurrency] = useState<"USD" | "SYP">(
    "USD",
  );

  // Public Data
  const [settings, setSettings] = useState<CompanySettings | null>(null);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedBrand, setSelectedBrand] = useState<string>("");
  const [selectedStorage, setSelectedStorage] = useState<string>("");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sortBy, setSortBy] = useState<"newest" | "price_asc" | "price_desc">(
    "newest",
  );

  // Modals
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [inquiryModalOpen, setInquiryModalOpen] = useState(false);
  const [inquirySuccess, setInquirySuccess] = useState(false);
  const [inquiryForm, setInquiryForm] = useState({
    customerName: "",
    phone: "",
    email: "",
    message: "",
  });

  // Auth & Admin State
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [loginForm, setLoginForm] = useState({
    username: "admin",
    password: "",
  });
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  const [adminKPIs, setAdminKPIs] = useState<DashboardKPIs | null>(null);
  const [adminDataLoading, setAdminDataLoading] = useState(false);

  // Admin Data Lists
  const [adminPurchases, setAdminPurchases] = useState<unknown[]>([]);
  const [adminSales, setAdminSales] = useState<unknown[]>([]);
  const [adminCustomers, setAdminCustomers] = useState<unknown[]>([]);
  const [adminSuppliers, setAdminSuppliers] = useState<unknown[]>([]);
  const [adminPayments, setAdminPayments] = useState<unknown[]>([]);
  const [adminExpenses, setAdminExpenses] = useState<unknown[]>([]);
  const [adminMovements, setAdminMovements] = useState<unknown[]>([]);
  const [statementData, setStatementData] = useState<{
    customer?: { name: string; phone: string };
    summary?: {
      totalDebit: number;
      totalCredit: number;
      outstandingBalance: number;
    };
    transactions?: Array<{
      date: string;
      reference: string;
      description: string;
      debit: number;
      credit: number;
      runningBalance: number;
    }>;
  } | null>(null);
  const [toastMessage, setToastMessage] = useState<{
    text: string;
    type: "success" | "error";
  } | null>(null);

  const showToast = (text: string, type: "success" | "error" = "success") => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage(null), 4000);
  };

  // 1. Initial Load of Public Settings, Brands & Products
  useEffect(() => {
    async function fetchPublicData() {
      try {
        const [settingsRes, brandsRes] = await Promise.all([
          apiFetch<{ success: boolean; data: CompanySettings }>(
            "/api/public/settings",
          ),
          apiFetch<{ success: boolean; data: Brand[] }>("/api/public/brands"),
        ]);

        if (settingsRes.data) setSettings(settingsRes.data);
        if (brandsRes.data) setBrands(brandsRes.data);
      } catch (err) {
        console.error("Failed to load initial settings:", err);
      }
    }

    fetchPublicData();
  }, []);

  // Fetch Public Products with Filters
  useEffect(() => {
    async function fetchProducts() {
      setLoadingProducts(true);
      try {
        const params = new URLSearchParams();
        if (selectedBrand) params.append("brandId", selectedBrand);
        if (searchQuery) params.append("search", searchQuery);
        if (selectedStorage) params.append("storage", selectedStorage);
        if (inStockOnly) params.append("inStockOnly", "true");
        params.append("sort", sortBy);

        const res = await apiFetch<{ success: boolean; data: Product[] }>(
          `/api/public/products?${params.toString()}`,
        );
        if (res.data) setProducts(res.data);
      } catch (err) {
        console.error("Failed to load products:", err);
      } finally {
        setLoadingProducts(false);
      }
    }

    fetchProducts();
  }, [selectedBrand, searchQuery, selectedStorage, inStockOnly, sortBy]);

  // Check Existing Session
  useEffect(() => {
    const token = getStoredToken();
    if (token) {
      apiFetch<{ success: boolean; data: { user: User } }>("/api/auth/me")
        .then((res) => {
          if (res.data?.user) {
            setCurrentUser(res.data.user);
          }
        })
        .catch(() => {
          removeStoredToken();
          setCurrentUser(null);
        });
    }
  }, []);

  // Load Admin Data when user switches to Admin Portal
  useEffect(() => {
    if (activeTab === "admin" && currentUser) {
      loadAdminOverview();
    }
  }, [activeTab, adminTab, currentUser]);

  const loadAdminOverview = async () => {
    setAdminDataLoading(true);
    try {
      const [
        kpisRes,
        salesRes,
        purchasesRes,
        paymentsRes,
        expensesRes,
        movementsRes,
        custRes,
        suppRes,
      ] = await Promise.all([
        apiFetch<{ success: boolean; data: DashboardKPIs }>(
          "/api/admin/reports/dashboard",
        ),
        apiFetch<{ success: boolean; data: unknown[] }>(
          "/api/admin/sales-invoices",
        ),
        apiFetch<{ success: boolean; data: unknown[] }>(
          "/api/admin/purchase-invoices",
        ),
        apiFetch<{ success: boolean; data: unknown[] }>("/api/admin/payments"),
        apiFetch<{ success: boolean; data: unknown[] }>("/api/admin/expenses"),
        apiFetch<{ success: boolean; data: unknown[] }>(
          "/api/admin/inventory/movements?limit=30",
        ),
        apiFetch<{ success: boolean; data: unknown[] }>("/api/admin/customers"),
        apiFetch<{ success: boolean; data: unknown[] }>("/api/admin/suppliers"),
      ]);

      if (kpisRes.data) setAdminKPIs(kpisRes.data);
      if (salesRes.data) setAdminSales(salesRes.data);
      if (purchasesRes.data) setAdminPurchases(purchasesRes.data);
      if (paymentsRes.data) setAdminPayments(paymentsRes.data);
      if (expensesRes.data) setAdminExpenses(expensesRes.data);
      if (movementsRes.data) setAdminMovements(movementsRes.data);
      if (custRes.data) setAdminCustomers(custRes.data);
      if (suppRes.data) setAdminSuppliers(suppRes.data);
    } catch (err) {
      console.error("Failed to load admin data:", err);
    } finally {
      setAdminDataLoading(false);
    }
  };

  // Currency Converter Formatter
  const formatMoney = (usdAmount: number) => {
    if (selectedCurrency === "USD") {
      return `$${usdAmount.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
    }
    const rate = settings?.exchange_rate_usd_to_syp || 15200;
    const syp = Math.round(usdAmount * rate);
    return `${syp.toLocaleString("ar-SY")} ل.س`;
  };

  // WhatsApp Message Generator
  const openWhatsApp = (productName?: string) => {
    const rawNumber = settings?.whatsapp || "963944112233";
    const cleanNumber = rawNumber.replace(/[^0-9]/g, "");
    const message = productName
      ? `مرحباً، أود الاستفسار وطلب تسعير بالجملة لهاتف: ${productName} المتوفر لديكم في منصة القمة.`
      : `مرحباً، أود الاستفسار عن قائمة أسعار الهواتف المحمولة بالجملة والكميات المتوفرة.`;
    window.open(
      `https://wa.me/${cleanNumber}?text=${encodeURIComponent(message)}`,
      "_blank",
    );
  };

  // Handle Login
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginLoading(true);
    setLoginError("");
    try {
      const res = await apiFetch<{
        success: boolean;
        data: { token: string; user: User };
      }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify(loginForm),
      });

      if (res.data?.token) {
        setStoredToken(res.data.token);
        setCurrentUser(res.data.user);
        showToast(`أهلاً بك، ${res.data.user.fullName}`);
      }
    } catch (err: unknown) {
      const error = err as Error;
      setLoginError(error.message);
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = () => {
    removeStoredToken();
    setCurrentUser(null);
    setActiveTab("home");
    showToast("تم تسجيل الخروج بنجاح");
  };

  // Handle Quote Inquiry
  const handleInquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/public/inquiries", {
        method: "POST",
        body: JSON.stringify({
          ...inquiryForm,
          requestedItemsJson: selectedProduct
            ? JSON.stringify([
                {
                  id: selectedProduct.id,
                  name: selectedProduct.name,
                  model: selectedProduct.model,
                },
              ])
            : undefined,
        }),
      });

      setInquirySuccess(true);
      setTimeout(() => {
        setInquirySuccess(false);
        setInquiryModalOpen(false);
        setInquiryForm({ customerName: "", phone: "", email: "", message: "" });
      }, 3500);
    } catch (err: unknown) {
      const error = err as Error;
      showToast(error.message, "error");
    }
  };

  // Quick Action for Admin to Post a Purchase or Sales Invoice
  const postPurchaseInvoice = async (invoiceId: string) => {
    try {
      await apiFetch(`/api/admin/purchase-invoices/${invoiceId}/post`, {
        method: "POST",
      });
      showToast("تم اعتماد فاتورة الشراء وتوريد الهواتف للمستودع بنجاح");
      loadAdminOverview();
    } catch (err: unknown) {
      const error = err as Error;
      showToast(error.message, "error");
    }
  };

  const postSalesInvoice = async (invoiceId: string) => {
    try {
      await apiFetch(`/api/admin/sales-invoices/${invoiceId}/post`, {
        method: "POST",
      });
      showToast("تم اعتماد فاتورة البيع وخصم المخزون واحتساب الأرباح بنجاح");
      loadAdminOverview();
    } catch (err: unknown) {
      const error = err as Error;
      showToast(error.message, "error");
    }
  };

  const fetchCustomerStatement = async (customerId: string) => {
    try {
      const res = await apiFetch<{
        success: boolean;
        data: typeof statementData;
      }>(`/api/admin/customers/${customerId}/statement`);
      setStatementData(res.data);
    } catch (err: unknown) {
      const error = err as Error;
      showToast(error.message, "error");
    }
  };

  return (
    <div
      className="min-h-screen flex flex-col bg-slate-50 text-slate-900 font-sans antialiased"
      dir="rtl"
    >
      {/* Toast Alert */}
      {toastMessage && (
        <div
          className={`fixed top-5 left-1/2 -translate-x-1/2 z-50 px-6 py-3 rounded-xl shadow-xl flex items-center gap-3 text-sm font-medium transition-all ${
            toastMessage.type === "success"
              ? "bg-emerald-600 text-white"
              : "bg-rose-600 text-white"
          }`}
        >
          {toastMessage.type === "success" ? (
            <CheckCircle className="w-5 h-5" />
          ) : (
            <AlertTriangle className="w-5 h-5" />
          )}
          <span>{toastMessage.text}</span>
        </div>
      )}

      {/* Top Banner & Header */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200">
        {/* Top Currency & Contact Bar */}
        <div className="bg-slate-900 text-slate-300 text-xs px-4 py-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              مستودع الجملة المركزي نشط — تسليم فوري
            </span>
            <span className="hidden sm:inline-block text-slate-500">|</span>
            <span className="hidden sm:inline-block text-slate-400">
              سعر الصرف المعتمد: 1$ ={" "}
              {settings?.exchange_rate_usd_to_syp.toLocaleString("ar-SY")} ل.س
            </span>
          </div>

          <div className="flex items-center gap-3">
            {/* Currency Selector */}
            <div className="flex items-center bg-slate-800 rounded-lg p-0.5 border border-slate-700">
              <button
                onClick={() => setSelectedCurrency("USD")}
                className={`px-2 py-0.5 rounded text-xs font-semibold transition-colors ${
                  selectedCurrency === "USD"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                الدولار ($ USD)
              </button>
              <button
                onClick={() => setSelectedCurrency("SYP")}
                className={`px-2 py-0.5 rounded text-xs font-semibold transition-colors ${
                  selectedCurrency === "SYP"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                الليرة (ل.س SYP)
              </button>
            </div>

            {/* Direct WhatsApp Action */}
            <button
              onClick={() => openWhatsApp()}
              className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1 rounded-lg text-xs font-medium transition-all"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>واتساب المبيعات</span>
            </button>
          </div>
        </div>

        {/* Main Navbar */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          {/* Logo & Identity */}
          <div
            className="flex items-center gap-3 cursor-pointer"
            onClick={() => setActiveTab("home")}
          >
            <div className="w-10 h-10 rounded-xl bg-linear-to-tr from-indigo-600 to-indigo-800 flex items-center justify-center text-white shadow-md shadow-indigo-200">
              <Smartphone className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-lg text-slate-900 tracking-tight">
                  شركة القمة
                </span>
                <span className="bg-indigo-50 text-indigo-700 text-[10px] font-bold px-2 py-0.5 rounded-full border border-indigo-200/60">
                  تجارة الجملة
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                منصة توزيع الهواتف المحمولة الجديدة
              </p>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="hidden md:flex items-center gap-1 bg-slate-100/80 p-1 rounded-xl border border-slate-200/60">
            <button
              onClick={() => setActiveTab("home")}
              className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-all ${
                activeTab === "home"
                  ? "bg-white text-indigo-600 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              الرئيسية
            </button>
            <button
              onClick={() => setActiveTab("catalog")}
              className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-all ${
                activeTab === "catalog"
                  ? "bg-white text-indigo-600 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              كتالوج الهواتف ({products.length})
            </button>
            <button
              onClick={() => setActiveTab("about")}
              className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-all ${
                activeTab === "about"
                  ? "bg-white text-indigo-600 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              من نحن والضمان
            </button>
          </nav>

          {/* Action & Admin Button */}
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                setSelectedProduct(null);
                setInquiryModalOpen(true);
              }}
              className="hidden sm:flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold px-3.5 py-2 rounded-xl transition-all"
            >
              <Send className="w-3.5 h-3.5 text-indigo-600" />
              <span>طلب عرض سعر</span>
            </button>

            {/* Portal Switcher Button */}
            <button
              onClick={() => setActiveTab("admin")}
              className={`flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-xl transition-all ${
                activeTab === "admin"
                  ? "bg-indigo-600 text-white shadow-md shadow-indigo-200"
                  : "bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200/60"
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              <span>
                {currentUser ? "لوحة التحكم الإدارية" : "دخول الإدارة"}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1">
        {/* PUBLIC HOME TAB */}
        {activeTab === "home" && (
          <div>
            {/* Hero Section */}
            <section className="relative overflow-hidden bg-linear-to-b from-indigo-900 via-slate-900 to-slate-950 text-white py-16 px-4 sm:px-6 lg:px-8">
              <div className="max-w-7xl mx-auto relative z-10">
                <div className="max-w-3xl">
                  <div className="inline-flex items-center gap-2 bg-indigo-500/10 border border-indigo-400/20 text-indigo-300 text-xs px-3 py-1.5 rounded-full mb-6">
                    <Zap className="w-3.5 h-3.5 text-indigo-400" />
                    <span>
                      المصدر الأول للموزعين والمحلات في جميع المحافظات
                    </span>
                  </div>
                  <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight mb-6">
                    تجارة وتوزيع أحدث الهواتف الذكية{" "}
                    <span className="text-indigo-400">بالجملة</span> بأسعار
                    المصدر
                  </h1>
                  <p className="text-slate-300 text-base sm:text-lg mb-8 leading-relaxed">
                    نوفر لشركائنا من تجار التجزئة والموزعين أحدث أجهزة Apple,
                    Samsung, و Xiaomi الأصلية مع ضمان الوكالة، وتسليم فوري من
                    مستودعنا المركزي مع سجل أسعار وتوافر دقيق.
                  </p>

                  <div className="flex flex-wrap items-center gap-4">
                    <button
                      onClick={() => setActiveTab("catalog")}
                      className="bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm px-6 py-3.5 rounded-xl shadow-lg shadow-indigo-600/30 flex items-center gap-2 transition-all"
                    >
                      <span>استعراض الهواتف المتوفرة</span>
                      <ArrowRight className="w-4 h-4 rotate-180" />
                    </button>
                    <button
                      onClick={() => openWhatsApp()}
                      className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm px-6 py-3.5 rounded-xl flex items-center gap-2 transition-all shadow-lg shadow-emerald-600/20"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>تواصل مع قسم المبيعات</span>
                    </button>
                  </div>
                </div>

                {/* Features Pillars */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-16 pt-12 border-t border-slate-800">
                  <div className="bg-slate-800/50 backdrop-blur-sm p-5 rounded-2xl border border-slate-700/60">
                    <div className="w-10 h-10 rounded-xl bg-indigo-500/10 flex items-center justify-center text-indigo-400 mb-3">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <h3 className="font-bold text-sm text-white mb-1">
                      أجهزة جديدة 100%
                    </h3>
                    <p className="text-xs text-slate-400">
                      هواتف مغلقة بالكرتونة الأصلية مع ضمان المصنع الدولي
                      ومطابقة المواصفات.
                    </p>
                  </div>

                  <div className="bg-slate-800/50 backdrop-blur-sm p-5 rounded-2xl border border-slate-700/60">
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/10 flex items-center justify-center text-emerald-400 mb-3">
                      <Package className="w-5 h-5" />
                    </div>
                    <h3 className="font-bold text-sm text-white mb-1">
                      تسليم فوري من المستودع
                    </h3>
                    <p className="text-xs text-slate-400">
                      المخزون المعروض متوفر فعلياً في صالاتنا وجاهز للشحن
                      والتسليم المباشر.
                    </p>
                  </div>

                  <div className="bg-slate-800/50 backdrop-blur-sm p-5 rounded-2xl border border-slate-700/60">
                    <div className="w-10 h-10 rounded-xl bg-amber-500/10 flex items-center justify-center text-amber-400 mb-3">
                      <DollarSign className="w-5 h-5" />
                    </div>
                    <h3 className="font-bold text-sm text-white mb-1">
                      أسعار موزعين ثابتة
                    </h3>
                    <p className="text-xs text-slate-400">
                      أسعار بيع محددة بدقة بالدولار والليرة مع وضوح تام وسياسة
                      خصم للكميات.
                    </p>
                  </div>

                  <div className="bg-slate-800/50 backdrop-blur-sm p-5 rounded-2xl border border-slate-700/60">
                    <div className="w-10 h-10 rounded-xl bg-sky-500/10 flex items-center justify-center text-sky-400 mb-3">
                      <Clock className="w-5 h-5" />
                    </div>
                    <h3 className="font-bold text-sm text-white mb-1">
                      دعم وتوريد مستمر
                    </h3>
                    <p className="text-xs text-slate-400">
                      خدمة مبيعات متخصصة للرد على الاستفسارات وإصدار عروض
                      الأسعار بسرعة فائقة.
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Featured Catalog Preview */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-10">
                <div>
                  <h2 className="text-2xl font-bold text-slate-900">
                    الهواتف الأكثر طلباً بالجملة
                  </h2>
                  <p className="text-sm text-slate-500 mt-1">
                    تصفح أحدث الموديلات المتوفرة في المستودع بأسعار الموزعين
                  </p>
                </div>
                <button
                  onClick={() => setActiveTab("catalog")}
                  className="text-sm font-semibold text-indigo-600 hover:text-indigo-700 flex items-center gap-1"
                >
                  <span>عرض جميع الهواتف ({products.length})</span>
                  <ArrowRight className="w-4 h-4 rotate-180" />
                </button>
              </div>

              {/* Product Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {products.slice(0, 6).map((product) => (
                  <div
                    key={product.id}
                    className="bg-white rounded-2xl border border-slate-200/80 hover:border-indigo-300 shadow-sm hover:shadow-md transition-all overflow-hidden flex flex-col group"
                  >
                    {/* Header with Brand & Stock Badge */}
                    <div className="p-5 pb-3 flex items-start justify-between">
                      <div>
                        <span className="text-xs font-bold text-indigo-600 uppercase tracking-wider">
                          {product.brand_name_ar}
                        </span>
                        <h3 className="font-bold text-base text-slate-900 group-hover:text-indigo-600 transition-colors mt-0.5">
                          {product.name}
                        </h3>
                        <span className="text-xs text-slate-400 font-mono">
                          موديل: {product.model}
                        </span>
                      </div>

                      {product.is_available ? (
                        <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold px-2.5 py-1 rounded-full">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                          متوفر بالمستودع
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold px-2.5 py-1 rounded-full">
                          غير متوفر حالياً
                        </span>
                      )}
                    </div>

                    {/* Specs Pills */}
                    <div className="px-5 py-2 flex flex-wrap gap-1.5">
                      {product.variants.map((v) => (
                        <span
                          key={v.id}
                          className="bg-slate-100 text-slate-700 text-xs px-2 py-0.5 rounded-md font-medium"
                        >
                          {v.storage_capacity} - {v.color.split(" ")[0]}
                        </span>
                      ))}
                    </div>

                    {/* Description excerpt */}
                    <div className="px-5 py-2 text-xs text-slate-600 line-clamp-2 leading-relaxed">
                      {product.description}
                    </div>

                    {/* Price and Actions footer */}
                    <div className="mt-auto p-5 pt-3 bg-slate-50/50 border-t border-slate-100 flex items-center justify-between">
                      <div>
                        <span className="text-[11px] text-slate-400 block">
                          سعر الجملة المعتمد:
                        </span>
                        <span className="text-lg font-extrabold text-slate-900">
                          {formatMoney(product.min_price)}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setSelectedProduct(product)}
                          className="bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold px-3 py-2 rounded-xl transition-all"
                        >
                          المواصفات
                        </button>
                        <button
                          onClick={() => openWhatsApp(product.name)}
                          className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold px-3 py-2 rounded-xl flex items-center gap-1 transition-all"
                          title="طلب سريع عبر واتساب"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>طلب</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* PUBLIC CATALOG TAB */}
        {activeTab === "catalog" && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
            <div className="mb-8">
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
                كتالوج الهواتف المحمولة بالجملة
              </h1>
              <p className="text-sm text-slate-500 mt-1">
                تصفح جميع الهواتف الجديدة المتوفرة في المستودع وقوائم أسعار
                الموزعين
              </p>
            </div>

            {/* Filter Bar */}
            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/80 shadow-sm mb-8 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* Search */}
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ابحث بالاسم، الموديل أو المواصفات..."
                    className="w-full pl-3 pr-9 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                {/* Brand Filter */}
                <div>
                  <select
                    value={selectedBrand}
                    onChange={(e) => setSelectedBrand(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                  >
                    <option value="">جميع الماركات العالمية</option>
                    {brands.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name_ar} ({b.name})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Storage Filter */}
                <div>
                  <select
                    value={selectedStorage}
                    onChange={(e) => setSelectedStorage(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                  >
                    <option value="">جميع سعات التخزين</option>
                    <option value="128GB">128 جيجابايت</option>
                    <option value="256GB">256 جيجابايت</option>
                    <option value="512GB">512 جيجابايت</option>
                  </select>
                </div>

                {/* Sort */}
                <div>
                  <select
                    value={sortBy}
                    onChange={(e) =>
                      setSortBy(
                        e.target.value as "newest" | "price_asc" | "price_desc",
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                  >
                    <option value="newest">الترتيب: الأحدث أولاً</option>
                    <option value="price_asc">السعر: من الأقل للأعلى</option>
                    <option value="price_desc">السعر: من الأعلى للأقل</option>
                  </select>
                </div>
              </div>

              {/* Toggles */}
              <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs">
                <label className="flex items-center gap-2 cursor-pointer text-slate-700">
                  <input
                    type="checkbox"
                    checked={inStockOnly}
                    onChange={(e) => setInStockOnly(e.target.checked)}
                    className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>عرض الهواتف المتوفرة في المستودع فقط</span>
                </label>

                <span className="text-slate-400">
                  إجمالي النتائج: {products.length} هاتف
                </span>
              </div>
            </div>

            {/* Products Grid */}
            {loadingProducts ? (
              <div className="py-20 text-center">
                <div className="w-10 h-10 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
                <p className="text-sm text-slate-500">
                  جاري تحميل كتالوج الهواتف...
                </p>
              </div>
            ) : products.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center max-w-md mx-auto">
                <Smartphone className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                <h3 className="font-bold text-base text-slate-800">
                  لا توجد هواتف مطابقة لخيارات البحث
                </h3>
                <p className="text-xs text-slate-500 mt-1 mb-4">
                  جرب تغيير الماركة أو إزالة فلتر البحث
                </p>
                <button
                  onClick={() => {
                    setSelectedBrand("");
                    setSearchQuery("");
                    setSelectedStorage("");
                    setInStockOnly(false);
                  }}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold px-4 py-2 rounded-xl"
                >
                  إعادة ضبط الفلاتر
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {products.map((product) => (
                  <div
                    key={product.id}
                    className="bg-white rounded-2xl border border-slate-200/80 hover:border-indigo-300 shadow-sm hover:shadow-md transition-all overflow-hidden flex flex-col group"
                  >
                    <div className="p-5 pb-3 flex items-start justify-between">
                      <div>
                        <span className="text-xs font-bold text-indigo-600 uppercase tracking-wider">
                          {product.brand_name_ar}
                        </span>
                        <h3 className="font-bold text-base text-slate-900 group-hover:text-indigo-600 transition-colors mt-0.5">
                          {product.name}
                        </h3>
                        <span className="text-xs text-slate-400 font-mono">
                          موديل: {product.model}
                        </span>
                      </div>

                      {product.is_available ? (
                        <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold px-2.5 py-1 rounded-full">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                          متوفر ({product.total_stock} جهاز)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold px-2.5 py-1 rounded-full">
                          غير متوفر حالياً
                        </span>
                      )}
                    </div>

                    <div className="px-5 py-2 flex flex-wrap gap-1.5">
                      {product.variants.map((v) => (
                        <span
                          key={v.id}
                          className="bg-slate-100 text-slate-700 text-xs px-2 py-0.5 rounded-md font-medium"
                        >
                          {v.storage_capacity} - {v.color.split(" ")[0]}
                        </span>
                      ))}
                    </div>

                    <div className="px-5 py-2 text-xs text-slate-600 line-clamp-2 leading-relaxed">
                      {product.description}
                    </div>

                    <div className="mt-auto p-5 pt-3 bg-slate-50/50 border-t border-slate-100 flex items-center justify-between">
                      <div>
                        <span className="text-[11px] text-slate-400 block">
                          سعر الجملة:
                        </span>
                        <span className="text-lg font-extrabold text-slate-900">
                          {formatMoney(product.min_price)}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setSelectedProduct(product)}
                          className="bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold px-3 py-2 rounded-xl transition-all"
                        >
                          المواصفات
                        </button>
                        <button
                          onClick={() => openWhatsApp(product.name)}
                          className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold px-3 py-2 rounded-xl flex items-center gap-1 transition-all"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>طلب</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* PUBLIC ABOUT & GUARANTEE TAB */}
        {activeTab === "about" && (
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
            <div className="bg-white rounded-3xl border border-slate-200 p-8 sm:p-10 shadow-sm">
              <div className="w-12 h-12 rounded-2xl bg-indigo-50 flex items-center justify-center text-indigo-600 mb-6">
                <Building2 className="w-6 h-6" />
              </div>
              <h1 className="text-3xl font-extrabold text-slate-900 mb-4">
                {settings?.company_name}
              </h1>
              <p className="text-slate-600 leading-relaxed mb-8">
                نحن شركة متخصصة ورائدة في استيراد وتوزيع الهواتف الذكية الجديدة
                بالجملة. نعمل كشريك موثوق لمحلات الاتصالات، صالات العرض،
                والموزعين في مختلف المحافظات، من خلال توفير أحدث الإصدارات
                العالمية من الشركات المصنعة بأسعار منافسة وسرعة توريد عالية.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-6 border-t border-slate-100 mb-8">
                <div className="space-y-1">
                  <span className="text-xs text-slate-400 font-medium">
                    العنوان والمقر:
                  </span>
                  <p className="text-sm font-semibold text-slate-800">
                    {settings?.address}
                  </p>
                </div>
                <div className="space-y-1">
                  <span className="text-xs text-slate-400 font-medium">
                    هاتف الإدارة والمبيعات:
                  </span>
                  <p
                    className="text-sm font-semibold text-slate-800 font-mono"
                    dir="ltr"
                  >
                    {settings?.phone}
                  </p>
                </div>
                <div className="space-y-1">
                  <span className="text-xs text-slate-400 font-medium">
                    واتساب المبيعات المباشر:
                  </span>
                  <p
                    className="text-sm font-semibold text-slate-800 font-mono"
                    dir="ltr"
                  >
                    {settings?.whatsapp}
                  </p>
                </div>
                <div className="space-y-1">
                  <span className="text-xs text-slate-400 font-medium">
                    البريد الإلكتروني الرسمي:
                  </span>
                  <p className="text-sm font-semibold text-slate-800 font-mono">
                    {settings?.email}
                  </p>
                </div>
              </div>

              <div className="bg-slate-50 rounded-2xl p-6 border border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">
                    هل تملك متجر اتصالات وترغب في التعامل معنا؟
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    تواصل مباشرة مع فريق المبيعات لفتح حساب موزع معتمد.
                  </p>
                </div>
                <button
                  onClick={() => openWhatsApp()}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold px-4 py-2.5 rounded-xl flex items-center gap-2 whitespace-nowrap transition-all"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>بدء محادثة واتساب</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ADMIN MANAGEMENT PORTAL */}
        {activeTab === "admin" && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
            {!currentUser ? (
              /* Admin Login Form */
              <div className="max-w-md mx-auto bg-white rounded-3xl border border-slate-200 p-8 shadow-xl">
                <div className="w-12 h-12 rounded-2xl bg-indigo-50 flex items-center justify-center text-indigo-600 mb-6 mx-auto">
                  <Lock className="w-6 h-6" />
                </div>
                <h2 className="text-2xl font-bold text-center text-slate-900 mb-2">
                  تسجيل الدخول الإداري
                </h2>
                <p className="text-xs text-center text-slate-500 mb-6">
                  الدخول مخصص لمسؤولي الشركة وإدارة المخزون والمبيعات
                </p>

                {loginError && (
                  <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs p-3.5 rounded-xl mb-5 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 flex shrink-0" />
                    <span>{loginError}</span>
                  </div>
                )}

                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      اسم المستخدم
                    </label>
                    <input
                      type="text"
                      value={loginForm.username}
                      onChange={(e) =>
                        setLoginForm({ ...loginForm, username: e.target.value })
                      }
                      required
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      كلمة المرور
                    </label>
                    <input
                      type="password"
                      value={loginForm.password}
                      onChange={(e) =>
                        setLoginForm({ ...loginForm, password: e.target.value })
                      }
                      required
                      placeholder="••••••••"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loginLoading}
                    className="w-full bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold py-3 rounded-xl transition-all shadow-md shadow-indigo-200 disabled:opacity-50"
                  >
                    {loginLoading ? "جاري التحقق..." : "دخول لوحة التحكم"}
                  </button>

                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 text-[11px] text-slate-500 text-center">
                    بيانات المدير الافتراضية للتجربة:{" "}
                    <span className="font-mono font-bold text-slate-700">
                      admin
                    </span>{" "}
                    /{" "}
                    <span className="font-mono font-bold text-slate-700">
                      admin123456
                    </span>
                  </div>
                </form>
              </div>
            ) : (
              /* Authenticated Admin Dashboard */
              <div>
                {/* Admin Top Header & Sub-nav */}
                <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm mb-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-xl font-bold text-slate-900">
                        لوحة الإدارة والعمليات
                      </h2>
                      <span className="bg-indigo-100 text-indigo-800 text-xs font-semibold px-2.5 py-0.5 rounded-md">
                        {currentUser.role}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      المستخدم الحالي:{" "}
                      <span className="font-semibold text-slate-700">
                        {currentUser.fullName}
                      </span>{" "}
                      ({currentUser.email})
                    </p>
                  </div>

                  {/* Admin Navigation Pills */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      onClick={() => setAdminTab("dashboard")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                        adminTab === "dashboard"
                          ? "bg-indigo-600 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      📊 لوحة المؤشرات
                    </button>
                    <button
                      onClick={() => setAdminTab("sales")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                        adminTab === "sales"
                          ? "bg-indigo-600 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      💼 المبيعات والعملاء
                    </button>
                    <button
                      onClick={() => setAdminTab("purchases")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                        adminTab === "purchases"
                          ? "bg-indigo-600 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      📦 المشتريات والموردين
                    </button>
                    <button
                      onClick={() => setAdminTab("products")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                        adminTab === "products"
                          ? "bg-indigo-600 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      📱 المخزون والحركات
                    </button>
                    <button
                      onClick={() => setAdminTab("payments")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                        adminTab === "payments"
                          ? "bg-indigo-600 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      💰 الدفعات والذمم
                    </button>
                    <button
                      onClick={() => setAdminTab("expenses")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                        adminTab === "expenses"
                          ? "bg-indigo-600 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      📋 الصناديق والمصروفات
                    </button>
                    <button
                      onClick={() => setAdminTab("reports")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                        adminTab === "reports"
                          ? "bg-indigo-600 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      📈 تقارير الأرباح وتصدير
                    </button>

                    <button
                      onClick={handleLogout}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors mr-2"
                      title="تسجيل الخروج"
                    >
                      <LogOut className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* TAB 1: EXECUTIVE DASHBOARD */}
                {adminTab === "dashboard" && adminKPIs && (
                  <div className="space-y-6">
                    {/* Top KPI Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      {/* Total Sales */}
                      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
                        <div className="flex items-center justify-between text-slate-400 mb-2">
                          <span className="text-xs font-medium">
                            إجمالي المبيعات المعتمدة
                          </span>
                          <ShoppingCart className="w-4 h-4 text-indigo-500" />
                        </div>
                        <div className="text-2xl font-black text-slate-900">
                          ${adminKPIs.sales.totalRevenue.toLocaleString()}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1">
                          عدد الفواتير المعتمدة: {adminKPIs.sales.invoicesCount}
                        </div>
                      </div>

                      {/* Gross Profit */}
                      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
                        <div className="flex items-center justify-between text-slate-400 mb-2">
                          <span className="text-xs font-medium">
                            مجمل الأرباح الصافية
                          </span>
                          <TrendingUp className="w-4 h-4 text-emerald-500" />
                        </div>
                        <div className="text-2xl font-black text-emerald-600">
                          ${adminKPIs.profits.grossProfit.toLocaleString()}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1">
                          تكلفة البضاعة المباعة: $
                          {adminKPIs.sales.totalCOGS.toLocaleString()}
                        </div>
                      </div>

                      {/* Inventory Valuation */}
                      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
                        <div className="flex items-center justify-between text-slate-400 mb-2">
                          <span className="text-xs font-medium">
                            قيمة المخزون الحالي
                          </span>
                          <Package className="w-4 h-4 text-amber-500" />
                        </div>
                        <div className="text-2xl font-black text-slate-900">
                          $
                          {adminKPIs.inventory.totalInventoryCostValuation.toLocaleString()}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1">
                          إجمالي الهواتف بالمستودع:{" "}
                          {adminKPIs.inventory.totalPhonesInStock} جهاز
                        </div>
                      </div>

                      {/* Outstanding Receivables */}
                      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
                        <div className="flex items-center justify-between text-slate-400 mb-2">
                          <span className="text-xs font-medium">
                            ديون العملاء غير المسددة
                          </span>
                          <AlertTriangle className="w-4 h-4 text-rose-500" />
                        </div>
                        <div className="text-2xl font-black text-rose-600">
                          $
                          {adminKPIs.sales.outstandingReceivables.toLocaleString()}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1">
                          المحصل فعلياً: $
                          {adminKPIs.sales.totalCollected.toLocaleString()}
                        </div>
                      </div>
                    </div>

                    {/* Cash Balances Snapshot */}
                    <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
                      <h3 className="text-sm font-bold text-slate-900 mb-4 flex items-center gap-2">
                        <CreditCard className="w-4 h-4 text-indigo-600" />
                        <span>أرصدة الصناديق النقدية الحالية</span>
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {adminKPIs.cashBalances.map((acc) => (
                          <div
                            key={acc.id}
                            className="bg-slate-50 p-4 rounded-xl border border-slate-100 flex items-center justify-between"
                          >
                            <div>
                              <span className="text-xs font-bold text-slate-800">
                                {acc.name}
                              </span>
                              <span className="block text-[11px] text-slate-400">
                                العملة: {acc.currency}
                              </span>
                            </div>
                            <span className="text-lg font-black text-slate-900">
                              {acc.currency === "USD"
                                ? `$${acc.balance.toLocaleString()}`
                                : `${acc.balance.toLocaleString()} ل.س`}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 2: SALES INVOICES & CUSTOMERS */}
                {adminTab === "sales" && (
                  <div className="space-y-6">
                    <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
                      <div className="flex items-center justify-between mb-4">
                        <h3 className="font-bold text-base text-slate-900">
                          سجل فواتير المبيعات
                        </h3>
                        <span className="text-xs text-slate-400">
                          إجمالي الفواتير: {adminSales.length}
                        </span>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-right text-xs">
                          <thead className="bg-slate-50 text-slate-500 border-b border-slate-100 font-semibold">
                            <tr>
                              <th className="p-3">رقم الفاتورة</th>
                              <th className="p-3">العميل</th>
                              <th className="p-3">التاريخ</th>
                              <th className="p-3">الحالة</th>
                              <th className="p-3">الإجمالي</th>
                              <th className="p-3">التكلفة (COGS)</th>
                              <th className="p-3">الربح</th>
                              <th className="p-3">المتبقي</th>
                              <th className="p-3">الإجراء</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {adminSales.map((inv: unknown) => {
                              const s = inv as Record<string, unknown>;
                              return (
                                <tr
                                  key={String(s.id)}
                                  className="hover:bg-slate-50/50"
                                >
                                  <td className="p-3 font-mono font-bold text-slate-800">
                                    {String(s.invoice_number)}
                                  </td>
                                  <td className="p-3 font-medium text-slate-900">
                                    {String(s.customer_name)}
                                  </td>
                                  <td className="p-3 text-slate-500 font-mono">
                                    {String(s.invoice_date)}
                                  </td>
                                  <td className="p-3">
                                    <span
                                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                        s.status === "POSTED"
                                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                          : s.status === "DRAFT"
                                            ? "bg-amber-50 text-amber-700 border border-amber-200"
                                            : "bg-rose-50 text-rose-700 border border-rose-200"
                                      }`}
                                    >
                                      {s.status === "POSTED"
                                        ? "معتمدة"
                                        : s.status === "DRAFT"
                                          ? "مسودة"
                                          : "ملغاة"}
                                    </span>
                                  </td>
                                  <td className="p-3 font-bold text-slate-900">
                                    ${Number(s.total).toLocaleString()}
                                  </td>
                                  <td className="p-3 text-slate-500">
                                    $
                                    {Number(
                                      s.cost_of_goods_sold,
                                    ).toLocaleString()}
                                  </td>
                                  <td className="p-3 font-bold text-emerald-600">
                                    ${Number(s.profit).toLocaleString()}
                                  </td>
                                  <td className="p-3 font-semibold text-rose-600">
                                    $
                                    {Number(
                                      s.remaining_amount,
                                    ).toLocaleString()}
                                  </td>
                                  <td className="p-3">
                                    {s.status === "DRAFT" ? (
                                      <button
                                        onClick={() =>
                                          postSalesInvoice(String(s.id))
                                        }
                                        className="bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1 rounded text-xs font-medium"
                                      >
                                        اعتماد وخصم المخزون
                                      </button>
                                    ) : (
                                      <span className="text-slate-400 text-[11px]">
                                        مكتملة ومرحلة
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Customers List & Statements */}
                    <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
                      <h3 className="font-bold text-base text-slate-900 mb-4">
                        قائمة عملاء الجملة والذمم المالية
                      </h3>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        {adminCustomers.map((c: unknown) => {
                          const cust = c as Record<string, unknown>;
                          return (
                            <div
                              key={String(cust.id)}
                              className="p-4 rounded-xl border border-slate-200 bg-slate-50/50"
                            >
                              <h4 className="font-bold text-sm text-slate-900">
                                {String(cust.name)}
                              </h4>
                              <p className="text-xs text-slate-500 font-mono mt-0.5">
                                {String(cust.phone)}
                              </p>
                              <div className="mt-3 pt-2 border-t border-slate-200 flex items-center justify-between">
                                <span className="text-xs text-slate-400">
                                  الذمة المستحقة:
                                </span>
                                <span className="text-sm font-bold text-rose-600">
                                  $
                                  {Number(
                                    cust.total_outstanding_receivables || 0,
                                  ).toLocaleString()}
                                </span>
                              </div>
                              <button
                                onClick={() =>
                                  fetchCustomerStatement(String(cust.id))
                                }
                                className="w-full mt-3 bg-white hover:bg-slate-100 text-indigo-600 border border-indigo-200 text-xs font-semibold py-1.5 rounded-lg transition-all"
                              >
                                عرض كشف الحساب التراكمي
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 3: PURCHASES & SUPPLIERS */}
                {adminTab === "purchases" && (
                  <div className="space-y-6">
                    <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
                      <div className="flex items-center justify-between mb-4">
                        <h3 className="font-bold text-base text-slate-900">
                          سجل فواتير المشتريات والتوريد
                        </h3>
                        <span className="text-xs text-slate-400">
                          إجمالي الفواتير: {adminPurchases.length}
                        </span>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-right text-xs">
                          <thead className="bg-slate-50 text-slate-500 border-b border-slate-100 font-semibold">
                            <tr>
                              <th className="p-3">رقم الفاتورة</th>
                              <th className="p-3">المورد</th>
                              <th className="p-3">التاريخ</th>
                              <th className="p-3">الحالة</th>
                              <th className="p-3">الإجمالي</th>
                              <th className="p-3">المدفوع</th>
                              <th className="p-3">المتبقي للمورد</th>
                              <th className="p-3">الإجراء</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {adminPurchases.map((inv: unknown) => {
                              const p = inv as Record<string, unknown>;
                              return (
                                <tr
                                  key={String(p.id)}
                                  className="hover:bg-slate-50/50"
                                >
                                  <td className="p-3 font-mono font-bold text-slate-800">
                                    {String(p.invoice_number)}
                                  </td>
                                  <td className="p-3 font-medium text-slate-900">
                                    {String(p.supplier_name)}
                                  </td>
                                  <td className="p-3 text-slate-500 font-mono">
                                    {String(p.invoice_date)}
                                  </td>
                                  <td className="p-3">
                                    <span
                                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                        p.status === "POSTED"
                                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                          : "bg-amber-50 text-amber-700 border border-amber-200"
                                      }`}
                                    >
                                      {p.status === "POSTED"
                                        ? "معتمدة وموردة"
                                        : "مسودة"}
                                    </span>
                                  </td>
                                  <td className="p-3 font-bold text-slate-900">
                                    ${Number(p.total).toLocaleString()}
                                  </td>
                                  <td className="p-3 text-emerald-600 font-semibold">
                                    ${Number(p.paid_amount).toLocaleString()}
                                  </td>
                                  <td className="p-3 font-semibold text-rose-600">
                                    $
                                    {Number(
                                      p.remaining_amount,
                                    ).toLocaleString()}
                                  </td>
                                  <td className="p-3">
                                    {p.status === "DRAFT" ? (
                                      <button
                                        onClick={() =>
                                          postPurchaseInvoice(String(p.id))
                                        }
                                        className="bg-indigo-600 hover:bg-indigo-500 text-white px-2.5 py-1 rounded text-xs font-medium"
                                      >
                                        اعتماد وتوريد للمستودع
                                      </button>
                                    ) : (
                                      <span className="text-slate-400 text-[11px]">
                                        مكتملة ومرحلة
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 4: INVENTORY MOVEMENTS */}
                {adminTab === "products" && (
                  <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
                    <h3 className="font-bold text-base text-slate-900 mb-4">
                      سجل حركات المخزون التاريخية
                    </h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-right text-xs">
                        <thead className="bg-slate-50 text-slate-500 border-b border-slate-100 font-semibold">
                          <tr>
                            <th className="p-3">التاريخ والوقت</th>
                            <th className="p-3">الهاتف والمواصفات</th>
                            <th className="p-3">نوع الحركة</th>
                            <th className="p-3">الكمية</th>
                            <th className="p-3">التكلفة</th>
                            <th className="p-3">السبب والمرجع</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {adminMovements.map((mov: unknown) => {
                            const m = mov as Record<string, unknown>;
                            const isPositive = Number(m.quantity) > 0;
                            return (
                              <tr
                                key={String(m.id)}
                                className="hover:bg-slate-50/50"
                              >
                                <td className="p-3 font-mono text-slate-500">
                                  {String(m.created_at)}
                                </td>
                                <td className="p-3 font-medium text-slate-800">
                                  {String(m.product_name)} (
                                  {String(m.storage_capacity)} -{" "}
                                  {String(m.color)})
                                </td>
                                <td className="p-3 font-mono font-semibold text-slate-600">
                                  {String(m.type)}
                                </td>
                                <td
                                  className={`p-3 font-bold font-mono ${isPositive ? "text-emerald-600" : "text-rose-600"}`}
                                >
                                  {isPositive
                                    ? `+${String(m.quantity)}`
                                    : String(m.quantity)}
                                </td>
                                <td className="p-3 font-mono text-slate-700">
                                  ${Number(m.unit_cost).toLocaleString()}
                                </td>
                                <td className="p-3 text-slate-600">
                                  {String(m.reason)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* TAB 5: REPORTS & CSV EXPORTS */}
                {adminTab === "reports" && (
                  <div className="space-y-6">
                    <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
                      <h3 className="font-bold text-base text-slate-900 mb-2">
                        تصدير التقارير المالية والبيانات المباشرة
                      </h3>
                      <p className="text-xs text-slate-500 mb-6">
                        تصدير ملفات CSV مشفرة بنظام UTF-8 BOM متوافقة 100% مع
                        برنامج Microsoft Excel لعرض النصوص العربية والأرقام بدون
                        أي تشويه.
                      </p>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        <a
                          href="/api/admin/reports/export/sales"
                          download
                          className="p-4 rounded-xl border border-slate-200 hover:border-indigo-400 bg-slate-50 hover:bg-indigo-50/30 flex flex-col items-center justify-center text-center transition-all group"
                        >
                          <FileSpreadsheet className="w-8 h-8 text-indigo-600 mb-2 group-hover:scale-110 transition-transform" />
                          <span className="font-bold text-xs text-slate-800">
                            تقرير المبيعات والفواتير
                          </span>
                          <span className="text-[10px] text-slate-400 mt-0.5">
                            تنزيل Excel CSV
                          </span>
                        </a>

                        <a
                          href="/api/admin/reports/export/purchases"
                          download
                          className="p-4 rounded-xl border border-slate-200 hover:border-indigo-400 bg-slate-50 hover:bg-indigo-50/30 flex flex-col items-center justify-center text-center transition-all group"
                        >
                          <FileSpreadsheet className="w-8 h-8 text-emerald-600 mb-2 group-hover:scale-110 transition-transform" />
                          <span className="font-bold text-xs text-slate-800">
                            تقرير فواتير المشتريات
                          </span>
                          <span className="text-[10px] text-slate-400 mt-0.5">
                            تنزيل Excel CSV
                          </span>
                        </a>

                        <a
                          href="/api/admin/reports/export/inventory"
                          download
                          className="p-4 rounded-xl border border-slate-200 hover:border-indigo-400 bg-slate-50 hover:bg-indigo-50/30 flex flex-col items-center justify-center text-center transition-all group"
                        >
                          <FileSpreadsheet className="w-8 h-8 text-amber-600 mb-2 group-hover:scale-110 transition-transform" />
                          <span className="font-bold text-xs text-slate-800">
                            جرد وتقييم المخزون
                          </span>
                          <span className="text-[10px] text-slate-400 mt-0.5">
                            تنزيل Excel CSV
                          </span>
                        </a>

                        <a
                          href="/api/admin/reports/export/expenses"
                          download
                          className="p-4 rounded-xl border border-slate-200 hover:border-indigo-400 bg-slate-50 hover:bg-indigo-50/30 flex flex-col items-center justify-center text-center transition-all group"
                        >
                          <FileSpreadsheet className="w-8 h-8 text-rose-600 mb-2 group-hover:scale-110 transition-transform" />
                          <span className="font-bold text-xs text-slate-800">
                            تقرير المصروفات التشغيلية
                          </span>
                          <span className="text-[10px] text-slate-400 mt-0.5">
                            تنزيل Excel CSV
                          </span>
                        </a>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      {/* FOOTER */}
      <footer className="bg-slate-900 text-slate-400 text-xs border-t border-slate-800 py-8 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Smartphone className="w-5 h-5 text-indigo-400" />
            <span className="font-bold text-slate-200">
              {settings?.company_name || "شركة القمة لتجارة الهواتف بالجملة"}
            </span>
          </div>
          <p className="text-slate-500 text-center sm:text-right">
            منظومة إدارة المخزون، المبيعات والمشتريات والذمم المالية بالجملة —
            إصدار موثق بنظام العملات المزدوجة ($ USD / ل.س SYP)
          </p>
        </div>
      </footer>

      {/* PRODUCT DETAILS MODAL */}
      {selectedProduct && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 sm:p-8 max-h-[90vh] overflow-y-auto relative shadow-2xl">
            <button
              onClick={() => setSelectedProduct(null)}
              className="absolute top-5 left-5 p-2 rounded-full text-slate-400 hover:text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            <span className="text-xs font-bold text-indigo-600 uppercase">
              {selectedProduct.brand_name_ar}
            </span>
            <h2 className="text-2xl font-bold text-slate-900 mt-1 mb-2">
              {selectedProduct.name}
            </h2>
            <p className="text-xs text-slate-500 font-mono mb-6">
              رقم الموديل: {selectedProduct.model}
            </p>

            <div className="mb-6">
              <h3 className="font-bold text-sm text-slate-900 mb-2">
                الوصف العام:
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {selectedProduct.description}
              </p>
            </div>

            {/* Specifications Grid */}
            <div className="mb-6">
              <h3 className="font-bold text-sm text-slate-900 mb-3">
                المواصفات الفنية:
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {Object.entries(selectedProduct.specifications || {}).map(
                  ([key, val]) => (
                    <div
                      key={key}
                      className="bg-slate-50 p-2.5 rounded-xl border border-slate-100 flex items-center justify-between"
                    >
                      <span className="text-slate-500 font-medium">{key}:</span>
                      <span className="font-bold text-slate-800">
                        {String(val)}
                      </span>
                    </div>
                  ),
                )}
              </div>
            </div>

            {/* Available Variants & Pricing */}
            <div className="mb-6">
              <h3 className="font-bold text-sm text-slate-900 mb-3">
                النسخ والأسعار المتوفرة:
              </h3>
              <div className="space-y-2">
                {selectedProduct.variants.map((v) => (
                  <div
                    key={v.id}
                    className="p-3 rounded-xl border border-slate-200 flex items-center justify-between"
                  >
                    <div>
                      <span className="font-bold text-xs text-slate-900 block">
                        {v.storage_capacity} - {v.color}
                      </span>
                      <span className="text-[11px] text-slate-400 font-mono">
                        SKU: {v.sku}
                      </span>
                    </div>
                    <div className="text-left">
                      <span className="font-black text-base text-slate-900 block">
                        {formatMoney(v.sale_price)}
                      </span>
                      <span
                        className={`text-[10px] font-bold ${v.in_stock ? "text-emerald-600" : "text-rose-500"}`}
                      >
                        {v.in_stock ? "متوفر بالمستودع" : "غير متوفر"}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
              <button
                onClick={() => openWhatsApp(selectedProduct.name)}
                className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs py-3 rounded-xl flex items-center justify-center gap-2 shadow-md shadow-emerald-600/20"
              >
                <MessageCircle className="w-4 h-4" />
                <span>طلب الهاتف عبر واتساب</span>
              </button>
              <button
                onClick={() => {
                  setInquiryModalOpen(true);
                }}
                className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs px-5 py-3 rounded-xl"
              >
                طلب تسعير رسمي
              </button>
            </div>
          </div>
        </div>
      )}

      {/* QUOTATION / INQUIRY MODAL */}
      {inquiryModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-8 relative shadow-2xl">
            <button
              onClick={() => setInquiryModalOpen(false)}
              className="absolute top-5 left-5 p-2 rounded-full text-slate-400 hover:text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            <h2 className="text-xl font-bold text-slate-900 mb-1">
              طلب عرض سعر / تواصل تجاري
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              أدخل بيانات متجرك والكمية المطلوبة وسيتواصل معك مندوب المبيعات
            </p>

            {inquirySuccess ? (
              <div className="py-8 text-center space-y-3">
                <CheckCircle className="w-12 h-12 text-emerald-500 mx-auto" />
                <h3 className="font-bold text-base text-slate-900">
                  تم استلام طلبك بنجاح!
                </h3>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  تم تسجيل استفسارك وسيقوم فريق المبيعات بمراجعته والتواصل معك
                  على رقم هاتفك لتأكيد التوفر وعرض السعر النهائي.
                </p>
              </div>
            ) : (
              <form onSubmit={handleInquirySubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    اسم العميل أو اسم المتجر *
                  </label>
                  <input
                    type="text"
                    required
                    value={inquiryForm.customerName}
                    onChange={(e) =>
                      setInquiryForm({
                        ...inquiryForm,
                        customerName: e.target.value,
                      })
                    }
                    placeholder="مثال: معرض الأمل للاتصالات"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    رقم الهاتف أو الواتساب *
                  </label>
                  <input
                    type="tel"
                    required
                    value={inquiryForm.phone}
                    onChange={(e) =>
                      setInquiryForm({ ...inquiryForm, phone: e.target.value })
                    }
                    placeholder="مثال: 0944112233"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-left font-mono"
                    dir="ltr"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    البريد الإلكتروني (اختياري)
                  </label>
                  <input
                    type="email"
                    value={inquiryForm.email}
                    onChange={(e) =>
                      setInquiryForm({ ...inquiryForm, email: e.target.value })
                    }
                    placeholder="name@example.com"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-left font-mono"
                    dir="ltr"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    تفاصيل الهواتف والكميات المطلوبة
                  </label>
                  <textarea
                    rows={3}
                    value={inquiryForm.message}
                    onChange={(e) =>
                      setInquiryForm({
                        ...inquiryForm,
                        message: e.target.value,
                      })
                    }
                    placeholder="مثال: مطلوب 5 قطع آيفون 16 برو ماكس 256GB تيتانيوم صحراوي، مع التوصيل لمدينة حمص..."
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                {/* Important Disclaimer as required by Section 10 */}
                <div className="bg-amber-50 border border-amber-200 p-3 rounded-xl flex items-start gap-2.5 text-[11px] text-amber-800">
                  <Info className="w-4 h-4 flex shrink-0 text-amber-600 mt-0.5" />
                  <span>
                    <strong>تنويه نظامي:</strong> هذا النموذج يعد طلباً مبدئياً
                    واستفساراً عن الأسعار والتوافر، ولا يعتبر فاتورة بيع مؤكدة
                    حتى يتم اعتماده رسميّاً من قبل إدارة الشركة.
                  </span>
                </div>

                <button
                  type="submit"
                  className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs py-3 rounded-xl transition-all shadow-md shadow-indigo-200"
                >
                  إرسال طلب التسعير
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* STATEMENT OF ACCOUNT MODAL */}
      {statementData && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-3xl w-full p-6 sm:p-8 max-h-[90vh] overflow-y-auto relative shadow-2xl">
            <button
              onClick={() => setStatementData(null)}
              className="absolute top-5 left-5 p-2 rounded-full text-slate-400 hover:text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            <h2 className="text-xl font-bold text-slate-900 mb-1">
              كشف حساب تفصيلي تراكمي
            </h2>
            <p className="text-xs text-slate-500 mb-6">
              العميل:{" "}
              <span className="font-bold text-slate-800">
                {statementData.customer?.name || ""}
              </span>
            </p>

            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-100 font-semibold">
                  <tr>
                    <th className="p-3">التاريخ</th>
                    <th className="p-3">المرجع</th>
                    <th className="p-3">البيان</th>
                    <th className="p-3">مدين (+)</th>
                    <th className="p-3">دائن (-)</th>
                    <th className="p-3">الرصيد التراكمي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {statementData.transactions?.map((tx, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/50">
                      <td className="p-3 font-mono text-slate-500">
                        {String(tx.date)}
                      </td>
                      <td className="p-3 font-mono font-bold text-slate-800">
                        {String(tx.reference)}
                      </td>
                      <td className="p-3 text-slate-700">
                        {String(tx.description)}
                      </td>
                      <td className="p-3 font-mono text-slate-900">
                        {Number(tx.debit) > 0
                          ? `$${Number(tx.debit).toLocaleString()}`
                          : "-"}
                      </td>
                      <td className="p-3 font-mono text-emerald-600">
                        {Number(tx.credit) > 0
                          ? `$${Number(tx.credit).toLocaleString()}`
                          : "-"}
                      </td>
                      <td className="p-3 font-mono font-bold text-rose-600">
                        ${Number(tx.runningBalance).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
