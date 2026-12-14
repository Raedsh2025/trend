import { useEffect, useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Smartphone, Search, MessageCircle, Menu, X, LogIn, LogOut, Package, Tag, Plus, Pencil, Eye, EyeOff, LoaderCircle, Trash2, ShieldCheck, Building2, Phone, Mail, MapPin, ArrowLeft, RotateCcw } from "lucide-react";
import { apiFetch, getStoredToken, removeStoredToken, setStoredToken } from "./lib/api";
import type { Brand, CompanySettings, Product, User } from "./types";

type Result<T> = { success: boolean; data: T; message?: string };
const fallbackSettings: CompanySettings = { company_name: "TREND Phone", phone: "+963 986 727 493", whatsapp: "963986727493", email: "", address: "سوريا - حمص", base_currency: "USD", exchange_rate_usd_to_syp: 0 };
const price = (value: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(Number(value || 0));
const imageOf = (product: Product) => product.images?.find((item) => item.is_primary)?.url || product.images?.[0]?.url || "";

export default function App() {
  const [page, setPage] = useState<"home" | "products" | "about" | "admin">("home");
  const [settings, setSettings] = useState(fallbackSettings);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [brandFilter, setBrandFilter] = useState("");
  const [sort, setSort] = useState("newest");
  const [selected, setSelected] = useState<Product | null>(null);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [login, setLogin] = useState({ username: "admin", password: "" });
  const [loginError, setLoginError] = useState("");
  const [busy, setBusy] = useState(false);
  const [adminProducts, setAdminProducts] = useState<Product[]>([]);
  const [adminBrands, setAdminBrands] = useState<Brand[]>([]);
  const [adminSearch, setAdminSearch] = useState("");
  const [tab, setTab] = useState<"products" | "brands">("products");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState({ brandId: "", name: "", model: "", description: "", imageUrl: "", price: "0", storage: "256GB", color: "Black", sku: "TREND-001", stock: "1" });
  const [brandForm, setBrandForm] = useState({ name: "", nameAr: "" });
  const [notice, setNotice] = useState("");

  const filtered = useMemo(() => {
    const list = products.filter((p) => [p.name, p.model, p.brand_name, p.brand_name_ar].join(" ").toLowerCase().includes(search.toLowerCase()) && (!brandFilter || p.brand_id === brandFilter));
    return list.sort((a, b) => sort === "price_asc" ? a.min_price - b.min_price : sort === "price_desc" ? b.max_price - a.max_price : 0);
  }, [products, search, brandFilter, sort]);

  const filteredAdminProducts = useMemo(() => {
    const term = adminSearch.trim().toLowerCase();
    if (!term) return adminProducts;
    return adminProducts.filter((p) => [p.name, p.model, p.brand_name, p.brand_name_ar].join(" ").toLowerCase().includes(term));
  }, [adminProducts, adminSearch]);

  async function loadPublic() {
    setLoading(true);
    try {
      const [s, b, p] = await Promise.all([
        apiFetch<Result<CompanySettings>>("/api/public/settings"),
        apiFetch<Result<Brand[]>>("/api/public/brands"),
        apiFetch<Result<Product[]>>("/api/public/products?sort=newest")
      ]);
      if (s.data) setSettings({ ...fallbackSettings, ...s.data });
      setBrands(b.data || []);
      setProducts(p.data || []);
    } catch (error) {
      console.error(error);
      setNotice("تعذر الاتصال بالخادم. تأكد من تشغيل Backend.");
    } finally { setLoading(false); }
  }

  async function loadAdmin() {
    const [p, b] = await Promise.all([
      apiFetch<Result<Product[]>>("/api/admin/products"),
      apiFetch<Result<Brand[]>>("/api/admin/brands")
    ]);
    setAdminProducts(p.data || []);
    setAdminBrands(b.data || []);
  }

  useEffect(() => {
    void loadPublic();
    const token = getStoredToken();
    if (token) apiFetch<Result<{ user: User }>>("/api/auth/me").then((r) => setUser(r.data.user)).catch(() => removeStoredToken());
  }, []);

  useEffect(() => {
    if (page === "admin" && user) loadAdmin().catch((e) => setNotice(e instanceof Error ? e.message : "تعذر تحميل الإدارة."));
  }, [page, user]);

  function whatsapp(product?: Product) {
    const number = (settings.whatsapp || settings.phone || "963986727493").replace(/[^0-9]/g, "");
    if (!number) { setNotice("أضف رقم WhatsApp للشركة في إعدادات قاعدة البيانات."); return; }
    const message = product ? "مرحباً، أريد الاستفسار عن " + product.name + " - " + product.model : "مرحباً، أريد الاستفسار عن منتجات " + settings.company_name;
    window.open("https://wa.me/" + number + "?text=" + encodeURIComponent(message), "_blank", "noopener,noreferrer");
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setLoginError("");
    try {
      const r = await apiFetch<Result<{ token: string; user: User }>>("/api/auth/login", { method: "POST", body: JSON.stringify(login) });
      setStoredToken(r.data.token); setUser(r.data.user); setNotice("تم تسجيل الدخول.");
    } catch (e) { setLoginError(e instanceof Error ? e.message : "فشل تسجيل الدخول."); }
    finally { setBusy(false); }
  }

  function newProduct() {
    setEditing(null);
    setForm({ brandId: adminBrands[0]?.id || "", name: "", model: "", description: "", imageUrl: "", price: "0", storage: "256GB", color: "Black", sku: "TREND-" + Date.now().toString().slice(-6), stock: "1" });
    setFormOpen(true);
  }

  function editProduct(p: Product) {
    const v = p.variants?.[0];
    setEditing(p);
    setForm({ brandId: p.brand_id, name: p.name, model: p.model, description: p.description || "", imageUrl: p.images?.[0]?.url || "", price: String(v?.sale_price || p.min_price || 0), storage: v?.storage_capacity || "256GB", color: v?.color || "Black", sku: v?.sku || "TREND-" + Date.now(), stock: String(v?.current_stock || 0) });
    setFormOpen(true);
  }

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true);
    try {
      if (editing) {
        await apiFetch("/api/admin/products/" + editing.id, { method: "PATCH", body: JSON.stringify({ name: form.name, model: form.model, description: form.description, imageUrl: form.imageUrl, isPublished: Boolean(editing.is_published) }) });
      } else {
        await apiFetch("/api/admin/products", { method: "POST", body: JSON.stringify({
          brandId: form.brandId, name: form.name, model: form.model, description: form.description, imageUrl: form.imageUrl || undefined, isPublished: true, specifications: {},
          variants: [{ storageCapacity: form.storage, color: form.color, sku: form.sku, salePrice: Number(form.price), initialStock: Number(form.stock) }]
        }) });
      }
      setFormOpen(false); await Promise.all([loadAdmin(), loadPublic()]); setNotice(editing ? "تم تحديث الهاتف." : "تمت إضافة الهاتف.");
    } catch (e) { setNotice(e instanceof Error ? e.message : "تعذر حفظ الهاتف."); }
    finally { setBusy(false); }
  }

  async function visibility(p: Product) {
    try {
      await apiFetch("/api/admin/products/" + p.id, { method: "PATCH", body: JSON.stringify({ isPublished: !Boolean(p.is_published) }) });
      await Promise.all([loadAdmin(), loadPublic()]);
      setNotice(p.is_published ? "تم إخفاء الهاتف." : "تم نشر الهاتف.");
    } catch (e) { setNotice(e instanceof Error ? e.message : "تعذر تغيير حالة الهاتف."); }
  }

  async function archiveProduct(product: Product) {
    const archived = !Boolean(product.is_archived);
    const action = archived ? "أرشفة" : "استعادة";
    const warning = archived
      ? "سيختفي الهاتف من الموقع العام، مع الاحتفاظ ببياناته وصوره وسجل المخزون. يمكنك استعادته لاحقاً."
      : "سيعود الهاتف إلى قائمة الإدارة، لكنه سيبقى مخفياً عن الزوار حتى تقوم بنشره.";
    if (!window.confirm(`هل تريد ${action} «${product.name}»؟\n\n${warning}`)) return;

    setBusy(true);
    try {
      await apiFetch(`/api/admin/products/${product.id}/archive`, {
        method: "PATCH",
        body: JSON.stringify({ archived }),
      });
      await Promise.all([loadAdmin(), loadPublic()]);
      setNotice(archived ? "تمت أرشفة الهاتف ويمكن استعادته لاحقاً." : "تمت استعادة الهاتف.");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "تعذر تحديث الهاتف.");
    } finally {
      setBusy(false);
    }
  }

  async function addBrand(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true);
    try {
      await apiFetch("/api/admin/brands", { method: "POST", body: JSON.stringify(brandForm) });
      setBrandForm({ name: "", nameAr: "" }); await Promise.all([loadAdmin(), loadPublic()]); setNotice("تمت إضافة العلامة التجارية.");
    } catch (e) { setNotice(e instanceof Error ? e.message : "تعذر إضافة العلامة."); }
    finally { setBusy(false); }
  }

  async function deleteBrand(brand: Brand) {
    const productCount = Number(brand.product_count || 0);
    if (productCount > 0) {
      setNotice(`لا يمكن حذف ${brand.name_ar} لأنها مرتبطة بـ ${productCount} هاتف. انقل الهواتف إلى علامة أخرى أولاً.`);
      return;
    }
    if (!window.confirm(`هل أنت متأكد من حذف العلامة التجارية «${brand.name_ar}»؟ لا يمكن التراجع عن هذا الإجراء.`)) return;
    setBusy(true);
    try {
      await apiFetch(`/api/admin/brands/${brand.id}`, { method: "DELETE" });
      await Promise.all([loadAdmin(), loadPublic()]);
      setNotice("تم حذف العلامة التجارية بنجاح.");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "تعذر حذف العلامة التجارية.");
    } finally {
      setBusy(false);
    }
  }

  function signOut() { removeStoredToken(); setUser(null); setPage("home"); setNotice("تم تسجيل الخروج."); }

  return <div dir="rtl" className="trend-site min-h-screen bg-[#f6f8f9] text-slate-900">
    <div className="bg-slate-950 text-slate-200"><div className="mx-auto flex max-w-7xl justify-between px-4 py-2 text-xs sm:px-6"><span>TREND Phone · سوريا - حمص</span><span className="hidden sm:block">{settings.phone || "تواصل معنا"}</span></div></div>
    <header className="trend-header sticky top-0 z-40 border-b border-white/60 bg-white/65 backdrop-blur-2xl supports-[backdrop-filter]:bg-white/55"><div className="mx-auto flex h-[82px] max-w-[1440px] items-center justify-between px-5 sm:px-8 lg:px-12">
      <button onClick={() => setPage("home")} className="flex items-center gap-3 text-right"><img src="/trend-phone-logo.svg" alt="TREND Phone" className="h-14 w-14 object-contain sm:h-16 sm:w-16"/><span><b className="block text-xl font-black tracking-tight">TREND <span className="text-cyan-600">Phone</span></b><small className="text-[10px] font-semibold tracking-[.18em] text-slate-500">SMARTPHONE SHOWCASE</small></span></button>
      <nav className="hidden gap-1 md:flex">{([["home","الرئيسية"],["products","معرض الهواتف"],["about","عن الشركة"]] as const).map(([id,label]) => <button key={id} onClick={() => setPage(id)} className={"trend-nav-link rounded-full px-5 py-2.5 text-sm font-bold " + (page === id ? "trend-nav-active" : "text-slate-600 hover:bg-white/70")}>{label}</button>)}</nav>
      <div className="hidden items-center gap-2 md:flex"><button onClick={() => whatsapp()} className="trend-contact-button flex items-center gap-2 rounded-full px-5 py-3 text-sm font-bold text-white"><MessageCircle size={16}/> تواصل معنا</button><button onClick={() => setPage("admin")} aria-label="الإدارة" className="rounded-full border border-slate-200 p-3"><LogIn size={17}/></button></div>
      <button onClick={() => setMobileMenu(!mobileMenu)} className="rounded-xl border p-2 md:hidden"><Menu size={20}/></button>
    </div>{mobileMenu && <div className="trend-mobile-menu border-t border-white/50 bg-white/75 p-3 backdrop-blur-2xl md:hidden">{([["home","الرئيسية"],["products","معرض الهواتف"],["about","عن الشركة"],["admin","لوحة الإدارة"]] as const).map(([id,label]) => <button key={id} onClick={() => {setPage(id);setMobileMenu(false);}} className="block w-full p-3 text-right text-sm font-bold">{label}</button>)}</div>}</header>

    {notice && <div className="fixed left-4 top-24 z-[100] flex max-w-sm items-center gap-3 rounded-xl border bg-white px-4 py-3 text-sm shadow-xl"><span className="flex-1">{notice}</span><button onClick={() => setNotice("")}><X size={16}/></button></div>}

    {page === "home" && <main>
      <section className="trend-hero relative overflow-hidden bg-[#17232b] text-white"><div className="absolute inset-0 bg-[radial-gradient(circle_at_15%_20%,rgba(255,135,0,.28),transparent_35%),radial-gradient(circle_at_80%_80%,rgba(0,164,190,.18),transparent_30%)]"/><div className="trend-hero-inner relative mx-auto grid min-h-[590px] max-w-[1440px] items-center gap-14 px-5 py-20 sm:px-8 lg:grid-cols-[1.05fr_.95fr] lg:px-12 lg:py-24">
        <div><span className="rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs text-orange-200">TREND PHONE · حمص، سوريا</span><h1 className="mt-7 max-w-2xl text-4xl font-black leading-tight sm:text-6xl">التقنية التي تحبها، <span className="text-orange-300">في مكان واحد.</span></h1><p className="mt-6 max-w-xl leading-8 text-slate-300">اكتشف أحدث الهواتف الذكية من أشهر العلامات التجارية، وتعرّف على مواصفاتها واختر جهازك القادم بثقة.</p><div className="mt-8 flex flex-wrap gap-3"><button onClick={() => setPage("products")} className="flex items-center gap-2 rounded-full bg-white px-7 py-3.5 text-sm font-black text-slate-950">استكشف المعرض <ArrowLeft size={17}/></button><button onClick={() => whatsapp()} className="flex items-center gap-2 rounded-full border border-white/20 px-7 py-3.5 text-sm font-bold"><MessageCircle size={17}/> تواصل معنا</button></div><div className="mt-14 flex flex-wrap gap-12 border-t border-white/10 pt-8"><div><b className="block text-2xl">{products.length}+</b><small className="text-slate-400">هاتف في المعرض</small></div><div><b className="block text-2xl">{brands.length}+</b><small className="text-slate-400">علامة تجارية</small></div></div></div>
        <div className="trend-hero-visual mx-auto grid w-full max-w-[490px] grid-cols-2 gap-5"><div className="trend-visual-tile mt-14 flex aspect-[.78] flex-col items-center justify-center rounded-[2rem] border border-white/15 bg-white/[.07] shadow-2xl shadow-black/10"><Smartphone size={100} strokeWidth={1} className="text-orange-200"/><b className="mt-5">ابتكار بلا حدود</b></div><div className="trend-visual-tile flex aspect-[.78] flex-col items-center justify-center rounded-[2rem] border border-orange-300/20 bg-gradient-to-b from-orange-400/20 to-white/[.04] shadow-2xl shadow-black/10"><Smartphone size={120} strokeWidth={1} className="text-cyan-200"/><b className="mt-5">أحدث الإصدارات</b></div></div>
      </div></section>
      <section className="trend-brands-section relative overflow-hidden">
        <div className="pointer-events-none absolute -left-24 top-10 h-64 w-64 rounded-full bg-orange-100/60 blur-3xl"/>
        <div className="pointer-events-none absolute -right-24 bottom-0 h-64 w-64 rounded-full bg-cyan-100/60 blur-3xl"/>
        <div className="trend-section relative mx-auto max-w-[1440px] px-5 py-20 sm:px-8 lg:px-12">
          <div className="mb-9 flex flex-wrap items-end justify-between gap-5">
            <SectionTitle eyebrow="OUR BRANDS" title="علامات تثق بها" subtitle="اكتشف مجموعتنا من أشهر العلامات التجارية واختر ما يناسبك."/>
            <button onClick={() => { setBrandFilter(""); setPage("products"); }} className="trend-all-brands inline-flex items-center gap-2 rounded-full border border-orange-200 bg-white/80 px-5 py-3 text-sm font-bold text-orange-700 transition hover:border-orange-400 hover:bg-orange-50">جميع العلامات <ArrowLeft size={16}/></button>
          </div>
          <div className="trend-brands-grid grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-4">
            {brands.map((b, index) => <button key={b.id} onClick={() => {setBrandFilter(b.id);setPage("products");}} className="trend-brand-card group relative flex min-h-[154px] flex-col items-stretch overflow-hidden rounded-[1.35rem] border bg-white p-5 text-right transition duration-300 sm:p-6">
              <span className="trend-brand-glow pointer-events-none absolute -left-8 -top-10 h-28 w-28 rounded-full opacity-0 transition duration-300 group-hover:opacity-100"/>
              <span className="flex items-center justify-between">
                <span className="trend-brand-mark flex h-14 w-14 items-center justify-center rounded-2xl text-xl font-black transition duration-300">{b.name.slice(0,1).toUpperCase()}</span>
                <span className="trend-brand-index text-[10px] font-bold tracking-[.18em]">{String(index + 1).padStart(2,"0")}</span>
              </span>
              <span className="mt-5 flex items-end justify-between gap-2">
                <span><b className="block text-base font-extrabold text-slate-900">{b.name_ar}</b><small className="mt-1 block text-xs font-medium text-slate-400" dir="ltr">{b.name}</small></span>
                <span className="trend-brand-arrow flex h-9 w-9 shrink-0 items-center justify-center rounded-full"><ArrowLeft size={16}/></span>
              </span>
              <span className="mt-4 text-[11px] font-bold text-slate-400 transition group-hover:text-orange-700">استكشف الهواتف</span>
            </button>)}
            {!brands.length && <div className="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white/70 p-8 text-center text-sm text-slate-500">ستظهر العلامات التجارية هنا عند إضافتها إلى المعرض.</div>}
          </div>
        </div>
      </section>
      <section className="trend-featured bg-white py-20"><div className="mx-auto max-w-[1440px] px-5 sm:px-8 lg:px-12"><div className="mb-8 flex items-end justify-between"><SectionTitle eyebrow="Featured Phones" title="أحدث الهواتف"/><button onClick={() => setPage("products")} className="text-sm font-bold text-orange-700">عرض الكل ←</button></div><ProductGrid products={products.slice(0,4)} loading={loading} onSelect={setSelected} onWhatsApp={whatsapp}/></div></section>
      <section className="trend-benefits mx-auto grid max-w-[1440px] gap-5 px-5 py-24 sm:px-8 md:grid-cols-3 lg:px-12"><Feature icon={<ShieldCheck/>} title="اختيارات موثوقة" text="أجهزة من علامات تجارية معروفة."/><Feature icon={<Tag/>} title="معلومات واضحة" text="تعرف على المواصفات والتفاصيل."/><Feature icon={<MessageCircle/>} title="تواصل مباشر" text="نحن جاهزون للإجابة عن استفساراتك."/></section>
    </main>}

    {page === "products" && <main className="mx-auto min-h-[70vh] max-w-7xl px-4 py-12 sm:px-6"><SectionTitle eyebrow="Phone Collection" title="معرض الهواتف" subtitle="ابحث وتصفح الهواتف المتاحة في معرضنا."/><div className="my-8 grid gap-3 rounded-2xl border bg-white p-4 md:grid-cols-[1fr_190px]"><label className="flex items-center gap-3 rounded-xl bg-slate-50 px-4"><Search size={18} className="text-slate-400"/><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ابحث عن هاتف أو موديل..." className="w-full bg-transparent py-3 text-sm outline-none"/></label><div className="trend-category-wrap flex min-w-0 items-center gap-2 overflow-x-auto rounded-2xl bg-[#f6f8f9] p-2 md:col-span-2"><button type="button" onClick={() => setBrandFilter("")} className={"trend-category-button shrink-0 rounded-xl px-4 py-2.5 text-sm font-bold " + (!brandFilter ? "is-active" : "")}>كل الهواتف</button>{brands.map((b) => <button type="button" key={b.id} onClick={() => setBrandFilter(b.id)} className={"trend-category-button shrink-0 rounded-xl px-4 py-2.5 text-sm font-bold " + (brandFilter === b.id ? "is-active" : "")}>{b.name_ar}</button>)}</div><select value={sort} onChange={(e) => setSort(e.target.value)} className="rounded-xl bg-slate-50 px-4 py-3 text-sm"><option value="newest">الأحدث أولاً</option><option value="price_asc">السعر الأقل</option><option value="price_desc">السعر الأعلى</option></select></div><ProductGrid products={filtered} loading={loading} onSelect={setSelected} onWhatsApp={whatsapp}/></main>}

    {page === "about" && <main className="mx-auto grid max-w-7xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2"><div><SectionTitle eyebrow="About TREND" title="نقرّب إليك أحدث ما تقدمه التقنية."/><p className="mt-6 leading-9 text-slate-600">{settings.company_name} وجهتك للتعرّف على مجموعة من الهواتف الذكية من أشهر العلامات التجارية. نقدم معلومات واضحة عن الأجهزة ومواصفاتها ونسهّل تواصلك مع فريق الشركة للاستفسار عن المنتجات.</p><button onClick={() => whatsapp()} className="mt-7 rounded-full bg-slate-950 px-6 py-3 text-sm font-bold text-white">تواصل معنا</button></div><div className="rounded-3xl bg-slate-950 p-9 text-white"><Building2 size={40} className="text-orange-300"/><h2 className="mt-5 text-2xl font-black">{settings.company_name}</h2><div className="mt-7 space-y-4 border-t border-white/10 pt-6 text-sm text-slate-300"><p className="flex gap-3"><Phone size={17}/>{settings.phone || "رقم الهاتف"}</p><p className="flex gap-3"><Mail size={17}/>{settings.email || "البريد الإلكتروني"}</p><p className="flex gap-3"><MapPin size={17}/>{settings.address || "عنوان الشركة"}</p></div></div></main>}

    {page === "admin" && <main className="mx-auto min-h-[75vh] max-w-7xl px-4 py-10 sm:px-6">{!user ? <form onSubmit={signIn} className="mx-auto max-w-md rounded-3xl border bg-white p-8 shadow-sm"><span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-950 text-white"><ShieldCheck size={26}/></span><h1 className="mt-5 text-center text-2xl font-black">دخول الإدارة</h1><p className="mt-2 text-center text-sm text-slate-500">سجل الدخول لإدارة معرض TREND.</p><label className="mt-7 block text-sm font-bold">اسم المستخدم<input required value={login.username} onChange={(e) => setLogin({...login,username:e.target.value})} className="mt-2 w-full rounded-xl border px-4 py-3"/></label><label className="mt-4 block text-sm font-bold">كلمة المرور<input required type="password" value={login.password} onChange={(e) => setLogin({...login,password:e.target.value})} className="mt-2 w-full rounded-xl border px-4 py-3"/></label>{loginError && <p className="mt-3 text-sm text-rose-600">{loginError}</p>}<button disabled={busy} className="mt-5 w-full rounded-xl bg-slate-950 py-3 font-bold text-white disabled:opacity-60">{busy ? "جارٍ الدخول..." : "تسجيل الدخول"}</button></form> : <><div className="mb-8 flex flex-wrap items-center justify-between gap-4"><div><small className="font-bold uppercase tracking-widest text-orange-600">Admin Dashboard</small><h1 className="mt-2 text-3xl font-black">لوحة التحكم</h1><p className="mt-2 text-sm text-slate-500">مرحباً {user.fullName || user.username}</p></div><button onClick={signOut} className="flex items-center gap-2 rounded-full border bg-white px-5 py-3 text-sm font-bold"><LogOut size={16}/> تسجيل الخروج</button></div><div className="mb-6 grid gap-4 sm:grid-cols-3"><Stat icon={<Package/>} label="الهواتف" value={String(adminProducts.length)}/><Stat icon={<Tag/>} label="العلامات التجارية" value={String(adminBrands.length)}/><Stat icon={<Eye/>} label="الهواتف المنشورة" value={String(adminProducts.filter((p) => Boolean(p.is_published)).length)}/></div><div className="overflow-hidden rounded-2xl border bg-white"><div className="flex flex-wrap items-center justify-between gap-3 border-b p-4"><div className="flex gap-2"><button onClick={() => setTab("products")} className={"rounded-xl px-4 py-2 text-sm font-bold " + (tab === "products" ? "bg-slate-950 text-white" : "bg-slate-100")}>الهواتف</button><button onClick={() => setTab("brands")} className={"rounded-xl px-4 py-2 text-sm font-bold " + (tab === "brands" ? "bg-slate-950 text-white" : "bg-slate-100")}>العلامات التجارية</button></div>{tab === "products" && <div className="flex flex-wrap items-center gap-2"><label className="flex items-center gap-2 rounded-xl border bg-slate-50 px-3"><Search size={15} className="text-slate-400"/><input value={adminSearch} onChange={(e) => setAdminSearch(e.target.value)} placeholder="ابحث في الهواتف..." className="w-40 bg-transparent py-2.5 text-sm outline-none sm:w-52"/></label><button onClick={newProduct} disabled={!adminBrands.length} title={!adminBrands.length ? "أضف علامة تجارية أولاً" : "إضافة هاتف"} className="flex items-center gap-2 rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"><Plus size={16}/> إضافة هاتف</button></div>}</div>{tab === "products" ? <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-right text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="p-4">الهاتف</th><th className="p-4">العلامة</th><th className="p-4">السعر</th><th className="p-4">الحالة</th><th className="p-4">الإجراءات</th></tr></thead><tbody className="divide-y">{filteredAdminProducts.map((p) => <tr key={p.id}><td className="p-4 font-bold">{p.name}<small className="block font-normal text-slate-400">{p.model}</small></td><td className="p-4">{p.brand_name_ar}</td><td className="p-4">{price(p.min_price || 0)}</td><td className="p-4">{p.is_archived ? <span className="font-bold text-amber-600">مؤرشف</span> : p.is_published ? "منشور" : "مخفي"}</td><td className="p-4"><div className="flex gap-2"><button onClick={() => editProduct(p)} disabled={Boolean(p.is_archived) || busy} className="rounded-lg border p-2 disabled:opacity-40" title="تعديل"><Pencil size={15}/></button>{!p.is_archived && <button onClick={() => visibility(p)} disabled={busy} className="rounded-lg border p-2 disabled:opacity-40" title="نشر أو إخفاء">{p.is_published ? <EyeOff size={15}/> : <Eye size={15}/>}</button>}<button onClick={() => archiveProduct(p)} disabled={busy} className={"rounded-lg border p-2 disabled:opacity-40 " + (p.is_archived ? "border-cyan-200 text-cyan-700" : "border-amber-200 text-amber-700")} title={p.is_archived ? "استعادة الهاتف" : "أرشفة الهاتف"}>{p.is_archived ? <RotateCcw size={15}/> : <Trash2 size={15}/>}</button></div></td></tr>)}{!filteredAdminProducts.length && <tr><td colSpan={5} className="p-10 text-center text-sm text-slate-500">{adminProducts.length ? "لا توجد نتائج مطابقة للبحث." : "لا توجد هواتف بعد. ابدأ بإضافة أول هاتف إلى المعرض."}</td></tr>}</tbody></table></div> : <div className="grid gap-6 p-5 md:grid-cols-2"><form onSubmit={addBrand} className="space-y-3 rounded-2xl bg-slate-50 p-5"><h3 className="font-black">إضافة علامة تجارية</h3><input required placeholder="Name in English" value={brandForm.name} onChange={(e) => setBrandForm({...brandForm,name:e.target.value})} className="w-full rounded-xl border bg-white px-4 py-3 text-sm"/><input required placeholder="الاسم بالعربية" value={brandForm.nameAr} onChange={(e) => setBrandForm({...brandForm,nameAr:e.target.value})} className="w-full rounded-xl border bg-white px-4 py-3 text-sm"/><button disabled={busy} className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white">إضافة</button></form><div><h3 className="mb-3 font-black">العلامات المسجلة</h3>{adminBrands.length ? adminBrands.map((b) => <div key={b.id} className="mb-2 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-3 text-sm"><div><b className="block">{b.name_ar}</b><span className="text-xs text-slate-400">{b.name} · {Number(b.product_count || 0)} هاتف</span></div><button type="button" disabled={busy || Number(b.product_count || 0) > 0} onClick={() => deleteBrand(b)} title={Number(b.product_count || 0) > 0 ? "انقل الهواتف المرتبطة أولاً" : "حذف العلامة التجارية"} className="flex items-center gap-2 rounded-lg border border-rose-200 px-3 py-2 text-xs font-bold text-rose-600 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"><Trash2 size={14}/> حذف</button></div>) : <p className="rounded-xl border border-dashed p-6 text-center text-sm text-slate-500">لا توجد علامات تجارية بعد. أضف أول علامة من النموذج.</p>}</div></div>}</div></>}</main>}

    <footer className="trend-footer mt-12 bg-[#111e27] text-slate-300"><div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-3"><div><img src="/trend-phone-logo.svg" alt="TREND Phone" className="h-20 w-20 object-contain"/><p className="mt-4 max-w-xs text-sm leading-7 text-slate-400">معرض إلكتروني للتعرّف على أحدث الهواتف الذكية ومواصفاتها.</p></div><div><b className="text-white">روابط سريعة</b><div className="mt-4 flex flex-col gap-3 text-sm text-slate-400"><button onClick={() => setPage("home")} className="text-right">الرئيسية</button><button onClick={() => setPage("products")} className="text-right">معرض الهواتف</button><button onClick={() => setPage("about")} className="text-right">عن الشركة</button></div></div><div><b className="text-white">تواصل معنا</b><p className="mt-4 text-sm text-slate-400">{settings.phone || "رقم الهاتف"} · {settings.email || "البريد الإلكتروني"}</p><button onClick={() => whatsapp()} className="mt-3 rounded-full bg-cyan-700 px-4 py-2 text-sm font-bold text-white">WhatsApp</button></div></div><div className="border-t border-white/10 py-4 text-center text-xs text-slate-500">© {new Date().getFullYear()} TREND Phone · سوريا - حمص · +963 986 727 493</div></footer>

    {selected && <ProductModal product={selected} onClose={() => setSelected(null)} onWhatsApp={() => whatsapp(selected)}/>}
    {formOpen && <div className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-slate-950/60 p-4"><form onSubmit={saveProduct} className="my-8 w-full max-w-xl space-y-4 rounded-3xl bg-white p-6 shadow-2xl"><div className="flex items-center justify-between"><h2 className="text-xl font-black">{editing ? "تعديل الهاتف" : "إضافة هاتف جديد"}</h2><button type="button" onClick={() => setFormOpen(false)} className="rounded-full bg-slate-100 p-2"><X size={18}/></button></div><div className="grid gap-3 sm:grid-cols-2"><Field label="اسم الهاتف"><input required value={form.name} onChange={(e) => setForm({...form,name:e.target.value})}/></Field><Field label="الموديل"><input required value={form.model} onChange={(e) => setForm({...form,model:e.target.value})}/></Field><Field label="العلامة التجارية"><select disabled={Boolean(editing)} value={form.brandId} onChange={(e) => setForm({...form,brandId:e.target.value})}>{adminBrands.map((b) => <option key={b.id} value={b.id}>{b.name_ar}</option>)}</select></Field><Field label="الوصف"><input value={form.description} onChange={(e) => setForm({...form,description:e.target.value})}/></Field><Field label="رابط صورة الهاتف"><input type="url" placeholder="https://example.com/phone.jpg" value={form.imageUrl} onChange={(e) => setForm({...form,imageUrl:e.target.value})}/></Field>{!editing && <><Field label="السعر بالدولار"><input required type="number" min="1" value={form.price} onChange={(e) => setForm({...form,price:e.target.value})}/></Field><Field label="سعة التخزين"><input required value={form.storage} onChange={(e) => setForm({...form,storage:e.target.value})}/></Field><Field label="اللون"><input required value={form.color} onChange={(e) => setForm({...form,color:e.target.value})}/></Field><Field label="الكمية"><input required type="number" min="0" value={form.stock} onChange={(e) => setForm({...form,stock:e.target.value})}/></Field></>}</div><button disabled={busy} className="w-full rounded-xl bg-orange-600 py-3.5 text-sm font-bold text-white disabled:opacity-60">{busy ? "جارٍ الحفظ..." : "حفظ الهاتف"}</button></form></div>}
  </div>;
}

function SectionTitle({ eyebrow, title, subtitle }: { eyebrow: string; title: string; subtitle?: string }) { return <div><small className="font-bold uppercase tracking-[.2em] text-orange-600">{eyebrow}</small><h2 className="mt-2 text-3xl font-black sm:text-4xl">{title}</h2>{subtitle && <p className="mt-2 text-sm text-slate-500">{subtitle}</p>}</div>; }
function ProductGrid({ products, loading, onSelect, onWhatsApp }: { products: Product[]; loading: boolean; onSelect: (p: Product) => void; onWhatsApp: (p: Product) => void }) {
  if (loading) return <div className="py-16 text-center text-slate-500"><LoaderCircle className="mx-auto animate-spin" size={28}/></div>;
  if (!products.length) return <div className="rounded-2xl border border-dashed bg-white py-16 text-center text-sm text-slate-500">لا توجد هواتف مطابقة حالياً.</div>;
  return <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">{products.map((p) => <article key={p.id} className="trend-product-card group overflow-hidden rounded-[1.6rem] border bg-white transition hover:-translate-y-1 hover:shadow-xl"><button onClick={() => onSelect(p)} className="block w-full text-right"><div className="trend-product-image relative flex h-60 items-center justify-center overflow-hidden bg-gradient-to-br from-[#f1f5f8] to-[#e7eef3]">{imageOf(p) ? <img src={imageOf(p)} alt={p.name} className="h-full w-full object-contain p-5"/> : <Smartphone size={112} strokeWidth={1} className="text-slate-400"/>}<span className="absolute right-4 top-4 rounded-full bg-white/90 px-3 py-1 text-[10px] font-bold">{p.brand_name_ar}</span></div><div className="p-5 sm:p-6"><b className="text-[15px] font-extrabold tracking-tight">{p.name}</b><small className="mt-1 block text-slate-400">{p.model}</small><div className="mt-5 flex items-center justify-between"><b className="text-sm text-orange-700">{p.min_price === p.max_price ? price(p.min_price) : price(p.min_price) + " – " + price(p.max_price)}</b><small className={p.is_available ? "text-cyan-700" : "text-slate-400"}>{p.is_available ? "متوفر" : "غير متوفر"}</small></div></div></button><div className="flex gap-2 px-5 pb-5"><button onClick={() => onSelect(p)} className="flex-1 rounded-xl border py-2.5 text-xs font-bold">التفاصيل</button><button onClick={() => onWhatsApp(p)} className="rounded-xl bg-cyan-700 px-3 text-white"><MessageCircle size={16}/></button></div></article>)}</div>;
}
function ProductModal({ product, onClose, onWhatsApp }: { product: Product; onClose: () => void; onWhatsApp: () => void }) { return <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/60 p-4" onClick={onClose}><div onClick={(e) => e.stopPropagation()} className="relative max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-white p-6"><button onClick={onClose} className="absolute left-5 top-5 rounded-full bg-slate-100 p-2"><X size={18}/></button><div className="grid gap-6 md:grid-cols-2"><div className="flex min-h-64 items-center justify-center rounded-2xl bg-slate-100">{imageOf(product) ? <img src={imageOf(product)} alt={product.name} className="max-h-80 object-contain p-5"/> : <Smartphone size={120} className="text-slate-400"/>}</div><div className="pt-5"><small className="font-bold text-orange-600">{product.brand_name_ar}</small><h2 className="mt-2 text-3xl font-black">{product.name}</h2><p className="mt-2 text-sm text-slate-400">{product.model}</p><p className="mt-5 text-sm leading-7 text-slate-600">{product.description}</p><b className="mt-5 block text-2xl text-orange-700">{price(product.min_price)}</b><button onClick={onWhatsApp} className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-700 py-3 font-bold text-white"><MessageCircle size={17}/> استفسر عبر WhatsApp</button></div></div><h3 className="mb-3 mt-8 font-black">الخيارات المتاحة</h3>{product.variants?.map((v) => <div key={v.id} className="mb-2 flex justify-between rounded-xl border p-3 text-sm"><span>{v.storage_capacity} · {v.color}</span><b>{price(v.sale_price)}</b><span className="text-slate-500">{v.in_stock ? "متوفر" : "غير متوفر"}</span></div>)}</div></div>; }
function Feature({ icon, title, text }: { icon: ReactNode; title: string; text: string }) { return <div className="trend-feature-card rounded-2xl border bg-white p-7"><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-50 text-orange-600">{icon}</span><h3 className="mt-4 font-black">{title}</h3><p className="mt-2 text-sm leading-7 text-slate-500">{text}</p></div>; }
function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: string }) { return <div className="flex items-center gap-4 rounded-2xl border bg-white p-5"><span className="flex h-12 w-12 items-center justify-center rounded-xl bg-orange-50 text-orange-600">{icon}</span><div><p className="text-xs text-slate-500">{label}</p><b className="mt-1 block text-2xl">{value}</b></div></div>; }
function Field({ label, children }: { label: string; children: ReactNode }) { return <label className="block text-sm font-semibold">{label}<span className="mt-2 block [&_input]:w-full [&_input]:rounded-xl [&_input]:border [&_input]:px-3 [&_input]:py-3 [&_select]:w-full [&_select]:rounded-xl [&_select]:border [&_select]:px-3 [&_select]:py-3">{children}</span></label>; }
