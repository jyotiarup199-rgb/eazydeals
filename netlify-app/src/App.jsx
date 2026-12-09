import React, { useEffect, useRef, useState } from "react";
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import { Turnstile } from "@marsidev/react-turnstile";
import Papa from "papaparse";
import { supabase } from "./supabase";

const currency = (value) => `₹${Number(value || 0).toLocaleString("en-IN")}`;
const turnstileSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY || "";
const defaultStoreSettings = {
  id: 1,
  store_name: "FindmyGears",
  logo_url: "/images/findmygears-logo.png",
  support_email: "",
  support_phone: "",
  upi_id: "",
  upi_payee_name: "FindmyGears",
  shipping_fee: 0,
  free_shipping_threshold: null,
  tax_rate: 0,
};
const defaultNotificationSettings = { id: 1, whatsapp_enabled: false, whatsapp_admin_phone: "" };

const defaultHeroSlides = [
  { image: "/images/electronics.jpg", target: "/deals" },
  { image: "/images/laptop.jpg", target: "/search?q=electronics" },
  { image: "/images/home.jpg", target: "/search?q=home" },
];

function brandLogoSource(logoUrl) {
  const value = String(logoUrl || "").trim();
  if (/^https?:\/\//i.test(value) || value.startsWith("/")) return value;
  return value ? `/images/brands/${encodeURIComponent(value)}` : "";
}

function editDistanceAtMostOne(left, right) {
  if (left === right) return 0;
  if (Math.abs(left.length - right.length) > 1) return 2;
  let leftIndex = 0;
  let rightIndex = 0;
  let edits = 0;
  while (leftIndex < left.length && rightIndex < right.length) {
    if (left[leftIndex] === right[rightIndex]) {
      leftIndex += 1;
      rightIndex += 1;
      continue;
    }
    edits += 1;
    if (edits > 1) return 2;
    if (left.length > right.length) leftIndex += 1;
    else if (right.length > left.length) rightIndex += 1;
    else {
      leftIndex += 1;
      rightIndex += 1;
    }
  }
  if (leftIndex < left.length || rightIndex < right.length) edits += 1;
  return edits;
}

function searchProducts(products, searchTerm) {
  const query = searchTerm.toLowerCase().trim();
  if (!query) return products;
  const queryTokens = query.split(/\s+/).filter(Boolean);
  return products.map((product) => {
    const specifications = product.specifications && typeof product.specifications === "object"
      ? Object.entries(product.specifications).flat().join(" ")
      : "";
    const fields = [product.name, product.description, product.category, specifications]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    const words = fields.split(/[^a-z0-9]+/).filter(Boolean);
    let score = fields.includes(query) ? 0 : 1;
    for (const token of queryTokens) {
      let tokenScore = Infinity;
      for (const word of words) {
        if (word === token) tokenScore = Math.min(tokenScore, 0);
        else if (token.length >= 3 && (word.startsWith(token) || (word.length >= 3 && token.startsWith(word)))) tokenScore = Math.min(tokenScore, 1);
        else if (token.length >= 4 && word.length >= 4 && editDistanceAtMostOne(token, word) === 1) tokenScore = Math.min(tokenScore, 2);
      }
      if (!Number.isFinite(tokenScore)) return null;
      score += tokenScore;
    }
    return { product, score };
  })
    .filter(Boolean)
    .sort((left, right) => left.score - right.score)
    .map(({ product }) => product);
}

const orderStatusTransitions = {
  "Payment Verified": ["Order Placed", "Cancelled"],
  "Order Placed": ["Shipped", "Cancelled"],
  Shipped: ["Delivered", "Cancelled"],
};
const isOrderPaymentVerified = (order) =>
  Boolean(order.payment_verified_at) ||
  ["Payment Verified", "Order Placed", "Shipped", "Delivered"].includes(order.status);

async function sendOrderWhatsAppAlert(orderId, accessToken) {
  const response = await fetch("/.netlify/functions/order-notification", {
    method: "POST",
    headers: {
      authorization: `Bearer ${accessToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ orderId }),
  });
  const result = await response.json().catch(() => ({}));
  if (response.ok && result.disabled) return result;
  if (!response.ok || !result.sent) {
    throw new Error(result.error || "The order was saved, but its WhatsApp alert could not be sent.");
  }
  return result;
}

function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const isAdminRoute = location.pathname.startsWith("/admin");
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [banners, setBanners] = useState([]);
  const [storeSettings, setStoreSettings] = useState(defaultStoreSettings);
  const [storeSettingsLoading, setStoreSettingsLoading] = useState(true);
  const [storeSettingsError, setStoreSettingsError] = useState("");
  const [whatsappAlertsEnabled, setWhatsappAlertsEnabled] = useState(false);
  const [cart, setCart] = useState([]);
  const [wishlist, setWishlist] = useState([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [authLoading, setAuthLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [pendingPurchaseId, setPendingPurchaseId] = useState(() => sessionStorage.getItem("eazydeals_pending_purchase") || "");
  const [pendingPurchaseCheckout, setPendingPurchaseCheckout] = useState(() => sessionStorage.getItem("eazydeals_pending_checkout") === "true");
  const [showSignInPrompt, setShowSignInPrompt] = useState(false);
  const searchTerm = new URLSearchParams(location.search).get("q")?.trim() || "";
  const pendingPurchase = products.find((product) => String(product.id) === pendingPurchaseId) || null;

  useEffect(() => {
    setQuery(location.pathname === "/search" ? searchTerm : "");
  }, [location.pathname, location.search]);

  async function loadPrivateState(user) {
    if (!user) {
      setCart([]);
      setWishlist([]);
      setProfile(null);
      return;
    }

    const [profileResult, cartResult, wishlistResult] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase.from("carts").select("quantity, products(*)").eq("user_id", user.id),
      supabase.from("wishlists").select("product_id").eq("user_id", user.id),
    ]);

    setProfile(profileResult.data);
    setCart((cartResult.data || []).map((row) => ({
      ...row.products,
      quantity: row.quantity,
    })));
    setWishlist((wishlistResult.data || []).map((row) => row.product_id));
  }

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    async function loadCatalog() {
      const [categoryResult, productResult] = await Promise.all([
        supabase.from("categories").select("*").order("name"),
        supabase.from("products").select("*").order("name"),
      ]);
      setCategories(categoryResult.data || []);
      setProducts(productResult.data || []);
      setLoading(false);
    }

    loadCatalog();
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      await loadPrivateState(data.session?.user);
      setAuthLoading(false);
    });

    const { data } = supabase.auth.onAuthStateChange(async (_event, nextSession) => {
      setSession(nextSession);
      await loadPrivateState(nextSession?.user);
      setAuthLoading(false);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!supabase) return undefined;
    let cancelled = false;
    async function loadBrands() {
      const { data, error } = await supabase
        .from("brands")
        .select("id, name, logo_url, sort_order")
        .eq("is_active", true)
        .order("sort_order")
        .order("name");
      if (cancelled) return;
      if (error) {
        setNotice(`Could not load brand logos: ${error.message}`);
        return;
      }
      setBrands(data || []);
    }
    void loadBrands();
    return () => { cancelled = true; };
  }, [location.pathname]);

  useEffect(() => {
    if (!supabase) {
      setStoreSettingsLoading(false);
      return undefined;
    }
    let cancelled = false;
    async function loadStoreSettings() {
      try {
        const { data, error } = await supabase.from("store_settings").select("*").eq("id", 1).maybeSingle();
        if (cancelled) return;
        if (error) {
          setStoreSettingsError(error.message);
          setNotice(`Could not load store settings: ${error.message}`);
        } else if (!data) {
          setStoreSettingsError("Store settings are missing. Apply the latest Supabase migration before checkout.");
        } else {
          setStoreSettings(data);
          setStoreSettingsError("");
        }
      } catch (error) {
        if (cancelled) return;
        const message = error.message || "Could not load store settings.";
        setStoreSettingsError(message);
        setNotice(message);
      } finally {
        if (!cancelled) setStoreSettingsLoading(false);
      }
    }
    void loadStoreSettings();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!supabase) return undefined;
    let cancelled = false;
    async function loadWhatsAppStatus() {
      try {
        const { data, error } = await supabase.from("store_whatsapp_status").select("whatsapp_enabled").eq("id", 1).maybeSingle();
        if (cancelled) return;
        if (error) {
          setNotice(`Could not load notification status: ${error.message}`);
          return;
        }
        setWhatsappAlertsEnabled(Boolean(data?.whatsapp_enabled));
      } catch (error) {
        if (!cancelled) setNotice(`Could not load notification status: ${error.message || "request failed"}`);
      }
    }
    void loadWhatsAppStatus();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!supabase) return undefined;
    let cancelled = false;
    async function loadBanners() {
      const { data, error } = await supabase
        .from("banners")
        .select("id, image_url, target_url, sort_order")
        .eq("is_active", true)
        .order("sort_order")
        .order("id");
      if (cancelled) return;
      if (error) {
        setNotice(`Could not load homepage banners: ${error.message}`);
        return;
      }
      setBanners(data || []);
    }
    void loadBanners();
    return () => { cancelled = true; };
  }, [location.pathname]);

  async function addToCart(product, checkoutAfterAdd = false) {
    if (!session) {
      sessionStorage.setItem("eazydeals_pending_purchase", String(product.id));
      sessionStorage.setItem("eazydeals_pending_checkout", String(checkoutAfterAdd));
      setPendingPurchaseId(String(product.id));
      setPendingPurchaseCheckout(checkoutAfterAdd);
      setShowSignInPrompt(true);
      return;
    }
    const existing = cart.find((item) => item.id === product.id);
    const quantity = (existing?.quantity || 0) + 1;
    const { error } = await supabase.from("carts").upsert({
      user_id: session.user.id,
      product_id: product.id,
      quantity,
    }, { onConflict: "user_id,product_id" });
    if (error) {
      setNotice(error.message);
      return;
    }
    setCart((current) => existing
      ? current.map((item) => item.id === product.id ? { ...item, quantity } : item)
      : [...current, { ...product, quantity }]);
    navigate(checkoutAfterAdd ? "/checkout" : "/cart");
  }

  useEffect(() => {
    if (!session || !pendingPurchase || location.pathname.startsWith("/admin")) return;
    sessionStorage.removeItem("eazydeals_pending_purchase");
    sessionStorage.removeItem("eazydeals_pending_checkout");
    setPendingPurchaseId("");
    const checkoutAfterAdd = pendingPurchaseCheckout;
    setPendingPurchaseCheckout(false);
    setShowSignInPrompt(false);
    void addToCart(pendingPurchase, checkoutAfterAdd);
  }, [session, pendingPurchase, pendingPurchaseCheckout, location.pathname]);

  useEffect(() => {
    const savedReturnTo = sessionStorage.getItem("eazydeals_auth_return_to");
    if (!session || pendingPurchaseId || location.pathname === "/login" || location.pathname.startsWith("/admin") || !savedReturnTo) return;
    sessionStorage.removeItem("eazydeals_auth_return_to");
    if (savedReturnTo.startsWith("/") && !savedReturnTo.startsWith("//")) navigate(savedReturnTo);
  }, [session, pendingPurchaseId, location.pathname, navigate]);

  useEffect(() => {
    if (location.pathname !== "/login" && !location.pathname.startsWith("/admin") && !authLoading && !loading && !session && pendingPurchase) {
      setShowSignInPrompt(true);
    }
    if (!loading && pendingPurchaseId && !pendingPurchase) {
      sessionStorage.removeItem("eazydeals_pending_purchase");
      sessionStorage.removeItem("eazydeals_pending_checkout");
      setPendingPurchaseId("");
      setPendingPurchaseCheckout(false);
    }
  }, [location.pathname, authLoading, loading, session, pendingPurchase, pendingPurchaseId]);

  async function updateCartQuantity(productId, quantity) {
    if (!session) return;
    if (quantity < 1) {
      await supabase.from("carts").delete().eq("user_id", session.user.id).eq("product_id", productId);
      setCart((current) => current.filter((item) => item.id !== productId));
      return;
    }
    await supabase.from("carts").update({ quantity }).eq("user_id", session.user.id).eq("product_id", productId);
    setCart((current) => current.map((item) => item.id === productId ? { ...item, quantity } : item));
  }

  async function toggleWishlist(productId) {
    if (!session) {
      setNotice("Please sign in to use your wishlist");
      return;
    }
    const saved = wishlist.includes(productId);
    if (saved) {
      await supabase.from("wishlists").delete().eq("user_id", session.user.id).eq("product_id", productId);
      setWishlist((current) => current.filter((id) => id !== productId));
    } else {
      await supabase.from("wishlists").insert({ user_id: session.user.id, product_id: productId });
      setWishlist((current) => [...current, productId]);
    }
  }

  const searchResults = searchProducts(products, searchTerm);

  return (
    <div className="app-shell">
      {!isAdminRoute && <>
        <div className="storefront-header">
          <div className="promo-bar"><span>Easy returns</span><i>·</i><span>Secure checkout</span><i>·</i><span>Great deals, every day</span></div>
          <Header
            query={query}
            setQuery={setQuery}
            session={session}
            categories={categories}
            cartCount={cart.reduce((sum, item) => sum + item.quantity, 0)}
            wishlistCount={wishlist.length}
            storeSettings={storeSettings}
          />
        </div>
        {brands.length > 0 && <BrandMarquee brands={brands} />}
        {notice && <button className="toast" onClick={() => setNotice("")}>{notice}<span>×</span></button>}
      </>}
      <Routes>
        <Route path="/" element={
          <Home products={products} categories={categories} brands={brands} banners={banners} addToCart={addToCart} wishlist={wishlist} toggleWishlist={toggleWishlist} loading={loading} />
        } />
        <Route path="/category/:name" element={
          <CatalogPage products={products} categories={categories} addToCart={addToCart} wishlist={wishlist} toggleWishlist={toggleWishlist} loading={loading} />
        } />
        <Route path="/product/:id" element={
          <ProductPage products={products} addToCart={addToCart} wishlist={wishlist} toggleWishlist={toggleWishlist} session={session} loading={loading} />
        } />
        <Route path="/search" element={
          <ProductCollectionPage eyebrow="SEARCH" title={searchTerm ? `Results for “${searchTerm}”` : "Search products"} products={searchResults} searchableProducts={products} searchTerm={searchTerm} categories={categories} {...{ addToCart, wishlist, toggleWishlist, loading }} />
        } />
        <Route path="/deals" element={
          <ProductCollectionPage eyebrow="LIMITED-TIME SAVINGS" title="Today’s deals" products={products.filter((product) => Number(product.discount) > 0).sort((a, b) => Number(b.discount) - Number(a.discount))} categories={categories} {...{ addToCart, wishlist, toggleWishlist, loading }} />
        } />
        <Route path="/brand/:name" element={
          <BrandPage products={products} addToCart={addToCart} wishlist={wishlist} toggleWishlist={toggleWishlist} loading={loading} />
        } />
        <Route path="/categories" element={
          <CategoryDirectoryPage categories={categories} />
        } />
        <Route path="/terms-and-conditions" element={<TermsAndConditionsPage />} />
        <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
        <Route path="/login" element={<AuthPage session={session} purchasePending={Boolean(pendingPurchaseId)} returnTo={location.state?.from || sessionStorage.getItem("eazydeals_auth_return_to")} storeSettings={storeSettings} />} />
        <Route path="/admin/login" element={<AuthPage session={session} adminMode storeSettings={storeSettings} />} />
        <Route path="/cart" element={<CartPage cart={cart} updateQuantity={updateCartQuantity} />} />
        <Route path="/wishlist" element={
          session ? <WishlistPage products={products.filter((product) => wishlist.includes(product.id))} addToCart={addToCart} toggleWishlist={toggleWishlist} /> : <Navigate to="/login" />
        } />
        <Route path="/checkout" element={
          session ? <CheckoutPage cart={cart} session={session} profile={profile} storeSettings={storeSettings} storeSettingsLoading={storeSettingsLoading} storeSettingsError={storeSettingsError} whatsappAlertsEnabled={whatsappAlertsEnabled} clearCart={() => setCart([])} /> : <Navigate to="/login" />
        } />
        <Route path="/orders" element={
          session ? <OrdersPage session={session} /> : <Navigate to="/login" />
        } />
        <Route path="/account" element={
          session ? <AccountPage session={session} profile={profile} setProfile={setProfile} /> : <Navigate to="/login" />
        } />
        <Route path="/admin" element={
          authLoading ? <main className="page"><p>Checking admin access…</p></main> :
            session && profile?.is_admin ? <AdminPage adminUserId={session.user.id} storeSettings={storeSettings} onStoreSettingsChanged={(settings) => { setStoreSettings(settings); setStoreSettingsError(""); setStoreSettingsLoading(false); }} onNotificationSettingsChanged={setWhatsappAlertsEnabled} /> :
              <AdminAccessPage session={session} storeSettings={storeSettings} />
        } />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
      {!isAdminRoute && <Footer storeSettings={storeSettings} />}
      {!isAdminRoute && showSignInPrompt && pendingPurchase && (
        <SignInPrompt
          product={pendingPurchase}
          onClose={() => {
            setShowSignInPrompt(false);
            sessionStorage.removeItem("eazydeals_pending_purchase");
            sessionStorage.removeItem("eazydeals_pending_checkout");
            setPendingPurchaseId("");
            setPendingPurchaseCheckout(false);
          }}
          onSignIn={() => {
            setShowSignInPrompt(false);
            navigate("/login");
          }}
        />
      )}
    </div>
  );
}

function AccountPage({ session, profile, setProfile }) {
  const [form, setForm] = useState({
    name: profile?.name || "",
    phone: profile?.phone || "",
    gender: profile?.gender || "",
    address: profile?.address || "",
    city: profile?.city || "",
    pincode: profile?.pincode || "",
    state: profile?.state || "",
  });
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    const { data, error } = await supabase.from("profiles").upsert({ id: session.user.id, email: session.user.email, ...form }).select().single();
    if (error) setMessage(error.message);
    else {
      setProfile(data);
      setMessage("Profile updated.");
    }
    setBusy(false);
  }

  async function logout() {
    await supabase.auth.signOut();
  }

  function change(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  return (
    <main className="page account-page">
      <div className="account-layout">
        <aside><span className="eyebrow">My account</span><h1>{profile?.name || session.user.email}</h1><Link to="/orders">My orders</Link><Link to="/wishlist">Wishlist</Link><button onClick={logout}>Sign out</button>{profile?.is_admin && <Link to="/admin">Admin panel</Link>}</aside>
        <form onSubmit={save}>
          <fieldset><legend>Personal information</legend><div className="field-row"><label>Name<input value={form.name} onChange={(event) => change("name", event.target.value)} /></label><label>Phone<input value={form.phone} onChange={(event) => change("phone", event.target.value)} /></label><label>Gender<select value={form.gender} onChange={(event) => change("gender", event.target.value)}><option value="">Select</option><option>Female</option><option>Male</option><option>Other</option></select></label></div></fieldset>
          <fieldset><legend>Delivery address</legend><label>Address<textarea value={form.address} onChange={(event) => change("address", event.target.value)} /></label><div className="field-row"><label>City<input value={form.city} onChange={(event) => change("city", event.target.value)} /></label><label>State<input value={form.state} onChange={(event) => change("state", event.target.value)} /></label><label>PIN code<input value={form.pincode} onChange={(event) => change("pincode", event.target.value)} /></label></div></fieldset>
          {message && <p className="form-success">{message}</p>}<button className="primary-button" type="submit" disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>
        </form>
      </div>
    </main>
  );
}

function OrdersPage({ session }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    supabase.from("orders").select("*, order_items(*)").eq("user_id", session.user.id).order("created_at", { ascending: false }).then(({ data }) => {
      setOrders(data || []);
      setLoading(false);
    });
  }, [session.user.id]);
  return (
    <main className="page">
      <div className="section-heading"><div><span>Track purchases</span><h1>My orders</h1></div></div>
      {loading ? <div className="loading-line">Loading orders…</div> : !orders.length ? <div className="empty-state"><h2>No orders yet</h2><Link className="primary-button" to="/">Start shopping</Link></div> :
        <div className="orders-list">{orders.map((order) => <article className="order-card" key={order.id}><div className="order-head"><div><span>Order</span><h2>{order.order_number}</h2></div><span className="status">{order.status}</span></div><p>{new Date(order.created_at).toLocaleDateString("en-IN", { dateStyle: "long" })} · {order.payment_method}</p>{order.order_items?.map((item) => <div className="order-line" key={item.id}><Image product={item} /><div><h3>{item.name}</h3><span>Qty {item.quantity}</span></div><strong>{currency(item.price * item.quantity)}</strong></div>)}</article>)}</div>}
    </main>
  );
}

function AdminPage({ adminUserId, storeSettings, onStoreSettingsChanged, onNotificationSettingsChanged }) {
  const [tab, setTab] = useState("overview");
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [banners, setBanners] = useState([]);
  const [orders, setOrders] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [productEditorOpen, setProductEditorOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [productForm, setProductForm] = useState({ name: "", description: "", price: "", stock: "", discount: "", image: "", category: "", specifications: [] });
  const [quickProductDrafts, setQuickProductDrafts] = useState({});
  const [savingQuickProductId, setSavingQuickProductId] = useState(null);
  const [categoryForm, setCategoryForm] = useState({ name: "", image: "" });
  const [brandForm, setBrandForm] = useState({ name: "", logoUrl: "", sortOrder: "0", isActive: true });
  const [editingBrand, setEditingBrand] = useState(null);
  const [brandLogoFile, setBrandLogoFile] = useState(null);
  const [notificationSettings, setNotificationSettings] = useState(defaultNotificationSettings);
  const [storeSettingsForm, setStoreSettingsForm] = useState(() => ({
    store_name: storeSettings.store_name || defaultStoreSettings.store_name,
    logo_url: storeSettings.logo_url || defaultStoreSettings.logo_url,
    support_email: storeSettings.support_email || "",
    support_phone: storeSettings.support_phone || "",
    upi_id: storeSettings.upi_id || import.meta.env.VITE_UPI_ID || "",
    upi_payee_name: storeSettings.upi_payee_name || storeSettings.store_name || defaultStoreSettings.upi_payee_name,
    shipping_fee: String(storeSettings.shipping_fee ?? 0),
    free_shipping_threshold: storeSettings.free_shipping_threshold == null ? "" : String(storeSettings.free_shipping_threshold),
    tax_rate: String(storeSettings.tax_rate ?? 0),
  }));
  const [notificationSettingsForm, setNotificationSettingsForm] = useState(defaultNotificationSettings);
  const [clockNow, setClockNow] = useState(() => new Date());
  const [bannerForm, setBannerForm] = useState({ imageUrl: "", targetUrl: "/", sortOrder: "0", isActive: true });
  const [editingBanner, setEditingBanner] = useState(null);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("success");
  const [importing, setImporting] = useState(false);
  const [productSearch, setProductSearch] = useState("");
  const [productCategory, setProductCategory] = useState("");
  const [stockFilter, setStockFilter] = useState("all");
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatus, setOrderStatus] = useState("");
  const [processingOrderId, setProcessingOrderId] = useState(null);
  const [paymentVerificationOrderId, setPaymentVerificationOrderId] = useState(null);
  const [paymentVerificationError, setPaymentVerificationError] = useState("");
  const [invoiceOrderId, setInvoiceOrderId] = useState(null);
  const [notificationRetryOrderId, setNotificationRetryOrderId] = useState(null);
  const [analyticsPeriod, setAnalyticsPeriod] = useState("30");
  const [userSearch, setUserSearch] = useState("");
  const refreshInProgress = useRef(false);
  const notificationSettingsInitialized = useRef(false);

  useEffect(() => {
    setStoreSettingsForm({
      store_name: storeSettings.store_name || defaultStoreSettings.store_name,
      logo_url: storeSettings.logo_url || defaultStoreSettings.logo_url,
      support_email: storeSettings.support_email || "",
      support_phone: storeSettings.support_phone || "",
      upi_id: storeSettings.upi_id || import.meta.env.VITE_UPI_ID || "",
      upi_payee_name: storeSettings.upi_payee_name || storeSettings.store_name || defaultStoreSettings.upi_payee_name,
      shipping_fee: String(storeSettings.shipping_fee ?? 0),
      free_shipping_threshold: storeSettings.free_shipping_threshold == null ? "" : String(storeSettings.free_shipping_threshold),
      tax_rate: String(storeSettings.tax_rate ?? 0),
    });
  }, [storeSettings]);

  useEffect(() => {
    const intervalId = window.setInterval(() => setClockNow(new Date()), 1000);
    return () => window.clearInterval(intervalId);
  }, []);

  const setNotice = (text, type = "success") => {
    setMessage(text);
    setMessageType(type);
  };

  async function refresh() {
    if (refreshInProgress.current) return;
    refreshInProgress.current = true;
    try {
      const [productResult, categoryResult, brandResult, bannerResult, orderResult, userResult, notificationResult] = await Promise.all([
        supabase.from("products").select("*").order("name"),
        supabase.from("categories").select("*").order("name"),
        supabase.from("brands").select("*").order("sort_order").order("name"),
        supabase.from("banners").select("*").order("sort_order").order("id"),
        supabase.from("orders").select("*, order_items(*)").order("created_at", { ascending: false }),
        supabase.from("profiles").select("*").order("created_at", { ascending: false }),
        supabase.from("store_notification_settings").select("*").eq("id", 1).maybeSingle(),
      ]);
      const failedResult = [productResult, categoryResult, brandResult, bannerResult, orderResult, userResult, notificationResult].find((result) => result.error);
      if (failedResult) {
        setNotice(failedResult.error.message, "error");
      } else {
        setProducts(productResult.data || []);
        setCategories(categoryResult.data || []);
        setBrands(brandResult.data || []);
        setBanners(bannerResult.data || []);
        setOrders(orderResult.data || []);
        setUsers(userResult.data || []);
        const notificationSettingsData = notificationResult.data || defaultNotificationSettings;
        setNotificationSettings(notificationSettingsData);
        if (!notificationSettingsInitialized.current) {
          setNotificationSettingsForm({
            whatsapp_enabled: Boolean(notificationSettingsData.whatsapp_enabled),
            whatsapp_admin_phone: notificationSettingsData.whatsapp_admin_phone || "",
          });
          notificationSettingsInitialized.current = true;
        }
      }
    } catch (error) {
      setNotice(error.message || "Could not refresh admin data.", "error");
    } finally {
      setLoading(false);
      refreshInProgress.current = false;
    }
  }

  useEffect(() => {
    void refresh();
    const intervalId = window.setInterval(() => { void refresh(); }, 10000);
    return () => window.clearInterval(intervalId);
  }, []);

  const lowStockProducts = products.filter((product) => Number(product.stock) > 0 && Number(product.stock) <= 5);
  const outOfStockProducts = products.filter((product) => Number(product.stock) === 0);
  const stockAttentionProducts = [...lowStockProducts, ...outOfStockProducts];
  const pendingOrders = orders.filter((order) => order.status === "Payment Submitted");
  const verifiedPaymentOrders = orders.filter(isOrderPaymentVerified);
  const fulfillmentOrders = orders.filter((order) => ["Order Placed", "Shipped"].includes(order.status));
  const deliveredOrders = orders.filter((order) => order.status === "Delivered");
  const analyticsCutoff = analyticsPeriod === "all" ? null : new Date(Date.now() - Number(analyticsPeriod) * 24 * 60 * 60 * 1000);
  const periodOrders = orders.filter((order) => !analyticsCutoff || new Date(order.created_at) >= analyticsCutoff);
  const revenueOrders = periodOrders.filter((order) => isOrderPaymentVerified(order) && order.status !== "Cancelled");
  const paidOrders = orders.filter((order) => isOrderPaymentVerified(order) && order.status !== "Cancelled");
  const periodRevenue = revenueOrders.reduce((sum, order) => sum + Number(order.total || 0), 0);
  const averageOrderValue = revenueOrders.length ? periodRevenue / revenueOrders.length : 0;
  const inventoryValue = products.reduce((sum, product) => sum + Number(product.price || 0) * Math.max(0, Number(product.stock || 0)), 0);
  const topSellingProducts = (() => {
    const sales = new Map();
    revenueOrders.forEach((order) => (order.order_items || []).forEach((item) => {
      const current = sales.get(item.name) || { name: item.name, units: 0, revenue: 0 };
      current.units += Number(item.quantity || 0);
      current.revenue += Number(item.price || 0) * Number(item.quantity || 0);
      sales.set(item.name, current);
    }));
    return [...sales.values()].sort((left, right) => right.units - left.units).slice(0, 5);
  })();
  const revenueTrend = Array.from({ length: 7 }, (_item, index) => {
    const day = new Date();
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() - (6 - index));
    const nextDay = new Date(day);
    nextDay.setDate(nextDay.getDate() + 1);
    const revenue = paidOrders.reduce((sum, order) => {
      const createdAt = new Date(order.created_at);
      return createdAt >= day && createdAt < nextDay ? sum + Number(order.total || 0) : sum;
    }, 0);
    return { label: day.toLocaleDateString("en-IN", { weekday: "short" }), revenue };
  });
  const revenueTrendMaximum = Math.max(1, ...revenueTrend.map((day) => day.revenue));
  const filteredProducts = products.filter((product) => {
    const matchesSearch = `${product.name} ${product.category || ""}`.toLowerCase().includes(productSearch.toLowerCase());
    const matchesCategory = !productCategory || product.category === productCategory;
    const stock = Number(product.stock);
    const matchesStock = stockFilter === "all" ||
      (stockFilter === "low" && stock > 0 && stock <= 5) ||
      (stockFilter === "attention" && stock <= 5) ||
      (stockFilter === "out" && stock === 0) ||
      (stockFilter === "available" && stock > 5);
    return matchesSearch && matchesCategory && matchesStock;
  });
  const customerById = new Map(users.map((user) => [user.id, user]));
  const filteredOrders = orders.filter((order) => {
    const customer = customerById.get(order.user_id);
    const searchText = `${order.order_number || ""} ${order.address || ""} ${order.payment_reference || ""} ${customer?.name || ""} ${customer?.email || ""} ${customer?.phone || ""}`.toLowerCase();
    const matchesStatus = !orderStatus ||
      (orderStatus === "payment_review" && order.status === "Payment Submitted") ||
      (orderStatus === "paid" && isOrderPaymentVerified(order)) ||
      (orderStatus === "fulfillment" && ["Order Placed", "Shipped"].includes(order.status)) ||
      order.status === orderStatus;
    return searchText.includes(orderSearch.toLowerCase()) && matchesStatus;
  });
  const filteredUsers = users.filter((user) =>
    `${user.name || ""} ${user.email || ""} ${user.phone || ""} ${user.city || ""}`.toLowerCase().includes(userSearch.toLowerCase()),
  );
  const tabs = [
    { id: "overview", label: "Overview" },
    { id: "products", label: "Products", count: products.length },
    { id: "categories", label: "Categories", count: categories.length },
    { id: "brands", label: "Brands", count: brands.length },
    { id: "banners", label: "Banners", count: banners.length },
    { id: "orders", label: "Orders", count: pendingOrders.length },
    { id: "customers", label: "Customers", count: users.length },
    { id: "settings", label: "Settings" },
  ];
  const bannerDestinations = [
    { label: "Home", path: "/" },
    { label: "Today’s deals", path: "/deals" },
    { label: "All categories", path: "/categories" },
    { label: "Search products", path: "/search" },
    { label: "Explore electronics", path: "/search?q=electronics" },
    { label: "Explore home products", path: "/search?q=home" },
    ...categories.map((category) => ({ label: `Category: ${category.name}`, path: `/category/${encodeURIComponent(category.name)}` })),
    ...brands.map((brand) => ({ label: `Brand: ${brand.name}`, path: `/brand/${encodeURIComponent(brand.name)}` })),
    ...products.map((product) => ({ label: `Product: ${product.name}`, path: `/product/${product.id}` })),
    { label: "Shopping cart", path: "/cart" },
    { label: "Wishlist", path: "/wishlist" },
    { label: "Customer account", path: "/account" },
    { label: "My orders", path: "/orders" },
    { label: "Terms & Conditions", path: "/terms-and-conditions" },
    { label: "Privacy Policy", path: "/privacy-policy" },
  ];

  async function importProducts(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setNotice("");
    setImporting(true);
    try {
      const { data: parsedRows, errors: parseErrors } = Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        transformHeader: (header) => header.trim().toLowerCase(),
      });
      if (parseErrors.length) {
        throw new Error(`CSV parsing failed on row ${parseErrors[0].row + 1}: ${parseErrors[0].message}`);
      }

      const rows = parsedRows.map((row, index) => {
        const name = row.name?.trim();
        const category = row.category?.trim();
        const price = Number(row.price);
        const stock = Number(row.stock || 0);
        const discount = Number(row.discount || 0);
        if (!name || !category || !Number.isFinite(price) || price <= 0 ||
            !Number.isInteger(stock) || stock < 0 ||
            !Number.isInteger(discount) || discount < 0 || discount > 100) {
          throw new Error(`Invalid product data on CSV row ${index + 2}. Check name, category, price, stock and discount.`);
        }
        return {
          name,
          description: row.description?.trim() || "",
          price,
          stock,
          discount,
          image: row.image?.trim() || "",
          category,
        };
      });
      if (!rows.length) throw new Error("The CSV contains no product rows.");

      const knownCategories = new Set(categories.map((category) => category.name.toLowerCase()));
      const newCategoriesByName = new Map();
      rows.forEach((row) => {
        const key = row.category.toLowerCase();
        if (!knownCategories.has(key) && !newCategoriesByName.has(key)) {
          newCategoriesByName.set(key, { name: row.category });
        }
      });
      const newCategories = [...newCategoriesByName.values()];
      if (newCategories.length) {
        const { error: categoryError } = await supabase.from("categories").insert(newCategories);
        if (categoryError) throw categoryError;
      }

      const { error: productError } = await supabase.from("products").insert(rows);
      if (productError) throw productError;
      setNotice(`Imported ${rows.length} products successfully.`);
      await refresh();
    } catch (importError) {
      setNotice(importError.message, "error");
    } finally {
      setImporting(false);
    }
  }

  async function saveProduct(event) {
    event.preventDefault();
    const price = Number(productForm.price);
    const stock = Number(productForm.stock);
    const discount = Number(productForm.discount || 0);
    if (!Number.isFinite(price) || price <= 0 ||
        !String(productForm.stock).trim() || !Number.isInteger(stock) || stock < 0 ||
        !Number.isInteger(discount) || discount < 0 || discount > 100) {
      setNotice("Enter a price above zero, whole-number stock, and discount between 0 and 100.", "error");
      return;
    }
    const specificationEntries = productForm.specifications
      .map(({ name, value }) => [name.trim(), value.trim()])
      .filter(([name, value]) => name || value);
    if (specificationEntries.some(([name, value]) => !name || !value)) {
      setNotice("Complete or remove each blank specification row.", "error");
      return;
    }
    const specificationNames = specificationEntries.map(([name]) => name.toLowerCase());
    if (new Set(specificationNames).size !== specificationNames.length) {
      setNotice("Specification names must be unique.", "error");
      return;
    }
    setSaving(true);
    const payload = {
      ...productForm,
      price,
      stock,
      discount,
      specifications: Object.fromEntries(specificationEntries),
    };
    const result = editingProduct
      ? await supabase.from("products").update(payload).eq("id", editingProduct.id)
      : await supabase.from("products").insert(payload);
    if (result.error) {
      setNotice(result.error.message, "error");
    } else {
      setNotice(editingProduct ? "Product updated." : "Product added.");
      setProductForm({ name: "", description: "", price: "", stock: "", discount: "", image: "", category: "", specifications: [] });
      setEditingProduct(null);
      setProductEditorOpen(false);
      await refresh();
    }
    setSaving(false);
  }

  function editProduct(product) {
    const quickDraft = quickProductDrafts[product.id];
    setEditingProduct(product);
    setProductForm({
      name: product.name || "",
      description: product.description || "",
      price: quickDraft?.price ?? product.price ?? "",
      stock: quickDraft?.stock ?? product.stock ?? "",
      discount: quickDraft?.discount ?? product.discount ?? "",
      image: product.image || "",
      category: product.category || "",
      specifications: product.specifications && typeof product.specifications === "object" && !Array.isArray(product.specifications)
        ? Object.entries(product.specifications).map(([name, value]) => ({ name, value: String(value) }))
        : [],
    });
    setQuickProductDrafts((current) => {
      const next = { ...current };
      delete next[product.id];
      return next;
    });
    setProductEditorOpen(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function startNewProduct() {
    setEditingProduct(null);
    setProductForm({ name: "", description: "", price: "", stock: "", discount: "", image: "", category: "", specifications: [] });
    setProductEditorOpen(true);
  }

  function updateQuickProductDraft(product, field, value) {
    setQuickProductDrafts((current) => {
      const existing = current[product.id] || {
        price: String(product.price ?? ""),
        stock: String(product.stock ?? ""),
        discount: String(product.discount ?? 0),
      };
      return { ...current, [product.id]: { ...existing, [field]: value } };
    });
  }

  function discardQuickProductDraft(productId) {
    setQuickProductDrafts((current) => {
      const next = { ...current };
      delete next[productId];
      return next;
    });
  }

  async function saveQuickProduct(product) {
    const draft = quickProductDrafts[product.id];
    if (!draft) return;
    const price = Number(draft.price);
    const stock = Number(draft.stock);
    const discount = Number(draft.discount);
    if (!Number.isFinite(price) || price <= 0 ||
        !String(draft.stock).trim() || !Number.isInteger(stock) || stock < 0 ||
        !Number.isInteger(discount) || discount < 0 || discount > 100) {
      setNotice("Enter a price above zero, whole-number stock, and discount between 0 and 100.", "error");
      return;
    }
    setSavingQuickProductId(product.id);
    try {
      const values = { price, stock, discount };
      const { error } = await supabase.from("products").update(values).eq("id", product.id);
      if (error) throw error;
      setProducts((current) => current.map((item) => item.id === product.id ? { ...item, ...values } : item));
      discardQuickProductDraft(product.id);
      setNotice("Price, stock and discount updated.");
    } catch (error) {
      setNotice(error.message, "error");
    } finally {
      setSavingQuickProductId(null);
    }
  }

  async function deleteProduct(id) {
    if (!window.confirm("Delete this product?")) return;
    const { error } = await supabase.from("products").delete().eq("id", id);
    if (error) setNotice(error.message, "error");
    else {
      setNotice("Product deleted.");
      await refresh();
    }
  }

  async function saveCategory(event) {
    event.preventDefault();
    setSaving(true);
    const { error } = await supabase.from("categories").insert(categoryForm);
    if (error) setNotice(error.message, "error");
    else {
      setCategoryForm({ name: "", image: "" });
      setNotice("Category added.");
      await refresh();
    }
    setSaving(false);
  }

  async function deleteCategory(category) {
    const inUse = products.some((product) => product.category === category.name);
    if (inUse) {
      setNotice("Move or remove this category’s products before deleting it.", "error");
      return;
    }
    if (!window.confirm(`Delete the "${category.name}" category?`)) return;
    const { error } = await supabase.from("categories").delete().eq("id", category.id);
    if (error) setNotice(error.message, "error");
    else {
      setNotice("Category deleted.");
      await refresh();
    }
  }

  function editBrand(brand) {
    setEditingBrand(brand);
    setBrandForm({
      name: brand.name,
      logoUrl: brand.logo_url,
      sortOrder: String(brand.sort_order ?? 0),
      isActive: brand.is_active,
    });
    setBrandLogoFile(null);
  }

  function resetBrandForm() {
    setEditingBrand(null);
    setBrandForm({ name: "", logoUrl: "", sortOrder: "0", isActive: true });
    setBrandLogoFile(null);
  }

  async function saveBrand(event) {
    event.preventDefault();
    const name = brandForm.name.trim();
    const sortOrder = Number(brandForm.sortOrder);
    const logoUrlInput = brandForm.logoUrl.trim();
    if (!name || !Number.isInteger(sortOrder) || sortOrder < 0) {
      setNotice("Enter a brand name and a whole-number display order of zero or more.", "error");
      return;
    }
    if (!brandLogoFile && !logoUrlInput) {
      setNotice("Add a logo image URL or choose an image file.", "error");
      return;
    }
    const allowedImageTypes = {
      "image/png": "png",
      "image/jpeg": "jpg",
      "image/webp": "webp",
    };
    if (brandLogoFile && !allowedImageTypes[brandLogoFile.type]) {
      setNotice("Brand logos must be PNG, JPG, or WebP images.", "error");
      return;
    }
    if (brandLogoFile && brandLogoFile.size > 3 * 1024 * 1024) {
      setNotice("Brand logo files must be 3 MB or smaller.", "error");
      return;
    }

    setSaving(true);
    let uploadedPath = null;
    let persisted = false;
    const oldStoragePath = editingBrand?.logo_storage_path || null;
    try {
      let logoUrl = logoUrlInput;
      let storagePath = editingBrand && logoUrlInput === editingBrand.logo_url
        ? editingBrand.logo_storage_path || null
        : null;
      if (brandLogoFile) {
        const extension = allowedImageTypes[brandLogoFile.type];
        const uploadPath = `${crypto.randomUUID()}.${extension}`;
        const { data, error } = await supabase.storage
          .from("brand-logos")
          .upload(uploadPath, brandLogoFile, {
            cacheControl: "31536000",
            contentType: brandLogoFile.type,
            upsert: false,
          });
        if (error) throw error;
        uploadedPath = data.path;
        storagePath = data.path;
        logoUrl = supabase.storage.from("brand-logos").getPublicUrl(data.path).data.publicUrl;
      }

      const brandRecord = {
        name,
        logo_url: logoUrl,
        logo_storage_path: storagePath,
        sort_order: sortOrder,
        is_active: brandForm.isActive,
      };
      const result = editingBrand
        ? await supabase.from("brands").update(brandRecord).eq("id", editingBrand.id)
        : await supabase.from("brands").insert(brandRecord);
      if (result.error) throw result.error;
      persisted = true;
      resetBrandForm();
      setNotice(editingBrand ? "Brand updated." : "Brand added.");
      await refresh();

      if (oldStoragePath && oldStoragePath !== storagePath) {
        const { error } = await supabase.storage.from("brand-logos").remove([oldStoragePath]);
        if (error) throw new Error(`Brand saved, but the previous logo could not be removed: ${error.message}`);
      }
    } catch (error) {
      let message = error.message || "Could not save this brand.";
      if (uploadedPath && !persisted) {
        const { error: cleanupError } = await supabase.storage.from("brand-logos").remove([uploadedPath]);
        if (cleanupError) message += ` Uploaded logo cleanup also failed: ${cleanupError.message}`;
      }
      setNotice(message, "error");
    } finally {
      setSaving(false);
    }
  }

  async function deleteBrand(brand) {
    if (!window.confirm(`Delete the "${brand.name}" brand from the storefront?`)) return;
    const { error } = await supabase.from("brands").delete().eq("id", brand.id);
    if (error) {
      setNotice(error.message, "error");
      return;
    }
    setNotice("Brand deleted.");
    await refresh();
    if (brand.logo_storage_path) {
      const { error: cleanupError } = await supabase.storage.from("brand-logos").remove([brand.logo_storage_path]);
      if (cleanupError) {
        setNotice(`Brand deleted, but its logo file could not be removed: ${cleanupError.message}`, "error");
        return;
      }
    }
  }

  async function toggleBrandVisibility(brand) {
    const { error } = await supabase
      .from("brands")
      .update({ is_active: !brand.is_active })
      .eq("id", brand.id);
    if (error) {
      setNotice(error.message, "error");
      return;
    }
    setNotice(`${brand.name} ${brand.is_active ? "hidden from" : "shown on"} the storefront.`);
    await refresh();
  }

  function editBanner(banner) {
    setEditingBanner(banner);
    setBannerForm({
      imageUrl: banner.image_url,
      targetUrl: banner.target_url,
      sortOrder: String(banner.sort_order),
      isActive: banner.is_active,
    });
  }

  function resetBannerForm() {
    setEditingBanner(null);
    setBannerForm({ imageUrl: "", targetUrl: "/", sortOrder: "0", isActive: true });
  }

  async function saveBanner(event) {
    event.preventDefault();
    const sortOrder = Number(bannerForm.sortOrder);
    const imageUrl = bannerForm.imageUrl.trim();
    const targetUrl = bannerForm.targetUrl.trim();
    if (!Number.isInteger(sortOrder) || sortOrder < 0) {
      setNotice("Display order must be a whole number of zero or more.", "error");
      return;
    }
    if (!(/^https:\/\//i.test(imageUrl) || imageUrl.startsWith("/")) || imageUrl.startsWith("//")) {
      setNotice("Use an HTTPS image URL or a site path beginning with a single slash.", "error");
      return;
    }
    if (!bannerDestinations.some((destination) => destination.path === targetUrl)) {
      setNotice("Choose a destination from the list.", "error");
      return;
    }
    setSaving(true);
    const bannerRecord = {
      image_url: imageUrl,
      target_url: targetUrl,
      sort_order: sortOrder,
      is_active: bannerForm.isActive,
    };
    try {
      const result = editingBanner
        ? await supabase.from("banners").update(bannerRecord).eq("id", editingBanner.id)
        : await supabase.from("banners").insert(bannerRecord);
      if (result.error) throw result.error;
      setNotice(editingBanner ? "Banner updated." : "Banner added.");
      resetBannerForm();
      await refresh();
    } catch (error) {
      setNotice(error.message || "Could not save this banner.", "error");
    } finally {
      setSaving(false);
    }
  }

  async function deleteBanner(banner) {
    if (!window.confirm("Delete this homepage banner?")) return;
    const { error } = await supabase.from("banners").delete().eq("id", banner.id);
    if (error) {
      setNotice(error.message, "error");
      return;
    }
    if (editingBanner?.id === banner.id) resetBannerForm();
    setNotice("Banner deleted.");
    await refresh();
  }

  async function toggleBannerVisibility(banner) {
    const { error } = await supabase
      .from("banners")
      .update({ is_active: !banner.is_active })
      .eq("id", banner.id);
    if (error) {
      setNotice(error.message, "error");
      return;
    }
    setNotice(`Banner ${banner.is_active ? "hidden from" : "shown on"} the homepage.`);
    await refresh();
  }

  async function saveStoreSettings(event) {
    event.preventDefault();
    const storeName = storeSettingsForm.store_name.trim();
    const logoUrl = storeSettingsForm.logo_url.trim();
    const upiId = storeSettingsForm.upi_id.trim();
    const shippingFee = Number(storeSettingsForm.shipping_fee);
    const freeShippingThreshold = storeSettingsForm.free_shipping_threshold === ""
      ? null
      : Number(storeSettingsForm.free_shipping_threshold);
    const taxRate = Number(storeSettingsForm.tax_rate);
    if (!storeName || storeName.length > 120) {
      setNotice("Enter a store name between 1 and 120 characters.", "error");
      return;
    }
    if (!(/^https:\/\/\S+$/i.test(logoUrl) || /^\/(?!\/)\S*$/.test(logoUrl))) {
      setNotice("Use a public HTTPS logo URL or a path on this site beginning with /.", "error");
      return;
    }
    if (upiId && !/^[\w.-]{2,256}@[A-Za-z]{2,64}$/.test(upiId)) {
      setNotice("Enter a valid UPI ID, such as merchant@bank.", "error");
      return;
    }
    if (!Number.isFinite(shippingFee) || shippingFee < 0 ||
        (freeShippingThreshold !== null && (!Number.isFinite(freeShippingThreshold) || freeShippingThreshold < 0)) ||
        !Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) {
      setNotice("Shipping, free-shipping threshold, and tax values must be valid non-negative amounts; tax cannot exceed 100%.", "error");
      return;
    }
    setSaving(true);
    try {
      const { data, error } = await supabase.from("store_settings").upsert({
        id: 1,
        store_name: storeName,
        logo_url: logoUrl,
        support_email: storeSettingsForm.support_email.trim() || null,
        support_phone: storeSettingsForm.support_phone.trim() || null,
        upi_id: upiId || null,
        upi_payee_name: storeSettingsForm.upi_payee_name.trim() || storeName,
        shipping_fee: shippingFee,
        free_shipping_threshold: freeShippingThreshold,
        tax_rate: taxRate,
      }).select("*").single();
      if (error) throw error;
      onStoreSettingsChanged(data);
      setNotice("Store settings saved.");
    } catch (error) {
      setNotice(error.message || "Could not save store settings.", "error");
    } finally {
      setSaving(false);
    }
  }

  async function saveNotificationSettings(event) {
    event.preventDefault();
    const phone = notificationSettingsForm.whatsapp_admin_phone.replace(/\D/g, "");
    if (notificationSettingsForm.whatsapp_enabled && (phone.length < 8 || phone.length > 15)) {
      setNotice("Enter a valid WhatsApp recipient number with country code (8–15 digits).", "error");
      return;
    }
    setSaving(true);
    try {
      const { data, error } = await supabase.from("store_notification_settings").upsert({
        id: 1,
        whatsapp_enabled: notificationSettingsForm.whatsapp_enabled,
        whatsapp_admin_phone: phone || null,
      }).select("*").single();
      if (error) throw error;
      setNotificationSettings(data);
      onNotificationSettingsChanged(Boolean(data.whatsapp_enabled));
      setNotificationSettingsForm({
        whatsapp_enabled: Boolean(data.whatsapp_enabled),
        whatsapp_admin_phone: data.whatsapp_admin_phone || "",
      });
      setNotice("Notification settings saved.");
    } catch (error) {
      setNotice(error.message || "Could not save notification settings.", "error");
    } finally {
      setSaving(false);
    }
  }

  async function signOutAdmin() {
    const { error } = await supabase.auth.signOut();
    if (error) setNotice(`Could not sign out: ${error.message}`, "error");
  }

  async function updateOrder(order, status) {
    const allowedStatuses = orderStatusTransitions[order.status] || [];
    if (!allowedStatuses.includes(status)) {
      setNotice("Orders must be paid before they can move through fulfilment.", "error");
      return;
    }
    setProcessingOrderId(order.id);
    try {
      const { data, error } = await supabase.from("orders")
        .update({ status })
        .eq("id", order.id)
        .eq("status", order.status)
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        setNotice("This order changed in another session. Refresh and try again.", "error");
        return;
      }
      setNotice("Order status updated.");
      await refresh();
    } catch (error) {
      setNotice(error.message, "error");
    } finally {
      setProcessingOrderId(null);
    }
  }

  async function verifyPayment(order) {
    if (order.status !== "Payment Submitted") {
      setNotice("Only submitted payments can be verified.", "error");
      return;
    }

    async function retryOrderWhatsAppAlert(order) {
      setNotificationRetryOrderId(order.id);
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        if (!data.session) throw new Error("Your admin session has expired. Sign in again to retry.");
        const result = await sendOrderWhatsAppAlert(order.id, data.session.access_token);
        setNotice(result.disabled ? "WhatsApp alerts are disabled in Settings." : `WhatsApp alert for ${order.order_number} sent.`);
        await refresh();
      } catch (error) {
        setNotice(error.message, "error");
        await refresh();
      } finally {
        setNotificationRetryOrderId(null);
      }
    }

    function openAdminOrder(order) {
      setTab("orders");
      setOrderStatus("");
      setOrderSearch(order.order_number || "");
    }
    if (!order.payment_reference?.trim()) {
      setNotice("This order has no transaction reference to verify.", "error");
      return;
    }
    setPaymentVerificationError("");
    setProcessingOrderId(order.id);
    try {
      const { data, error } = await supabase.from("orders")
        .update({
          status: "Payment Verified",
          payment_verified_at: new Date().toISOString(),
          payment_verified_by: adminUserId,
        })
        .eq("id", order.id)
        .eq("status", "Payment Submitted")
        .not("payment_reference", "is", null)
        .neq("payment_reference", "")
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        setPaymentVerificationError("The order changed or has no payment reference. Close this dialog and refresh the orders list.");
        return;
      }
      setPaymentVerificationOrderId(null);
      setNotice(`Payment for ${order.order_number} marked as verified.`);
      await refresh();
    } catch (error) {
      setPaymentVerificationError(error.message);
    } finally {
      setProcessingOrderId(null);
    }
  }

  return (
    <main className="page admin-page">
      <header className="admin-header">
        <div className="admin-header-copy">
          <Link className="admin-brand" to="/" aria-label={`${storeSettings.store_name} storefront`}><img src={storeSettings.logo_url || defaultStoreSettings.logo_url} alt={storeSettings.store_name || defaultStoreSettings.store_name} /></Link>
          <div className="admin-header-text">
            <span className="admin-eyebrow">STORE CONTROL CENTER</span>
            <h1>Admin dashboard</h1>
            <p>Manage your catalog, orders, and customer operations.</p>
          </div>
        </div>
        <div className="admin-header-meta"><div className="admin-clock"><strong>{clockNow.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true })}</strong><span>{clockNow.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</span></div><span className="admin-live-indicator"><i aria-hidden="true" />Live data · 10s sync</span><button type="button" className="admin-signout-button" onClick={signOutAdmin}>Sign out</button></div>
      </header>
      <div className="admin-layout">
        <aside className="admin-sidebar">
          <span className="admin-sidebar-title">WORKSPACE</span>
          <nav aria-label="Admin sections">{tabs.map((item) => (
            <button className={tab === item.id ? "active" : ""} onClick={() => setTab(item.id)} key={item.id}>
              <span>{item.label}</span>{item.count !== undefined && <b>{item.count}</b>}
            </button>
          ))}</nav>
          <div className="admin-sidebar-note"><strong>Store health</strong><span>{stockAttentionProducts.length ? `${stockAttentionProducts.length} items need stock attention` : "Inventory looks healthy"}</span></div>
        </aside>
        <section className="admin-content">
          {message && <div className={`admin-notice ${messageType}`} role="status">{message}<button onClick={() => setNotice("")} aria-label="Dismiss message">×</button></div>}
          {loading ? <div className="admin-loading">Loading store data…</div> : <>
            {tab === "overview" && <section className="admin-view">
              <div className="admin-section-heading"><div><span>OVERVIEW</span><h2>Store analytics</h2></div><div className="admin-overview-actions"><label>Reporting period<select value={analyticsPeriod} onChange={(event) => setAnalyticsPeriod(event.target.value)}><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="all">All time</option></select></label><button className="primary-button" onClick={startNewProduct}>＋ Add product</button></div></div>
              <div className="admin-stat-grid">
                <article className="admin-stat-card analytics-stat-card"><span>Verified revenue</span><strong>{currency(periodRevenue)}</strong><small>{revenueOrders.length} paid orders in period</small></article>
                <button className="admin-stat-card" onClick={() => { setTab("orders"); setOrderStatus(""); }}><span>Orders placed</span><strong>{periodOrders.length}</strong><small>All statuses in period <b>→</b></small></button>
                <article className="admin-stat-card analytics-stat-card"><span>Average paid order</span><strong>{currency(averageOrderValue)}</strong><small>Based on verified payments</small></article>
                <button className={`admin-stat-card ${pendingOrders.length ? "attention" : ""}`} onClick={() => { setTab("orders"); setOrderStatus("payment_review"); }}><span>Needs payment review</span><strong>{pendingOrders.length}</strong><small>Review submitted UPI payments <b>→</b></small></button>
              </div>
              <div className="admin-analytics-grid">
                <section className="admin-panel admin-revenue-panel">
                  <div className="admin-panel-heading"><div><span>VERIFIED SALES</span><h3>Revenue · last 7 days</h3></div><strong>{currency(revenueTrend.reduce((sum, day) => sum + day.revenue, 0))}</strong></div>
                  <div className="admin-revenue-chart" role="img" aria-label="Daily verified revenue for the last seven days">
                    {revenueTrend.map((day, index) => <div className="admin-revenue-day" key={`${day.label}-${index}`} title={`${day.label}: ${currency(day.revenue)}`}><span className="admin-revenue-value">{day.revenue ? currency(day.revenue) : "—"}</span><div className="admin-revenue-bar-track"><span style={{ height: `${day.revenue ? Math.max(8, day.revenue / revenueTrendMaximum * 100) : 2}%` }} /></div><span className="admin-revenue-label">{day.label}</span></div>)}
                  </div>
                </section>
                <section className="admin-panel">
                  <div className="admin-panel-heading"><div><span>PRODUCT PERFORMANCE</span><h3>Top sellers</h3></div><span className="admin-analytics-caption">Verified orders</span></div>
                  {topSellingProducts.length ? <div className="admin-top-sellers">{topSellingProducts.map((item, index) => <div className="admin-top-seller" key={item.name}><span>{index + 1}</span><div><strong>{item.name}</strong><small>{item.units} {item.units === 1 ? "unit" : "units"} sold</small></div><b>{currency(item.revenue)}</b></div>)}</div> : <p className="admin-empty">Verified order items will appear here.</p>}
                </section>
              </div>
              <div className="admin-operations-strip">
                <button onClick={() => setTab("products")}><span>Catalog products</span><strong>{products.length}</strong></button>
                <button onClick={() => { setTab("products"); setStockFilter("attention"); }}><span>Low or out of stock</span><strong>{stockAttentionProducts.length}</strong></button>
                <button onClick={() => setTab("customers")}><span>Customers</span><strong>{users.length}</strong></button>
                <article><span>Inventory at cost price</span><strong>{currency(inventoryValue)}</strong><small>Current stock × listed price</small></article>
              </div>
              <div className="admin-overview-grid">
                <section className="admin-panel">
                  <div className="admin-panel-heading"><div><span>RECENT ACTIVITY</span><h3>Latest orders</h3></div><button className="admin-text-button" onClick={() => setTab("orders")}>All orders →</button></div>
                  {orders.length ? <div className="admin-recent-orders">{orders.slice(0, 6).map((order) => { const customer = customerById.get(order.user_id); return <div className="admin-recent-row" key={order.id}><div><strong>{order.order_number}</strong><span>{customer?.name || customer?.email || "Customer"} · {new Date(order.created_at).toLocaleDateString("en-IN")} · {order.order_items?.length || 0} items</span></div><span className="admin-status">{order.status}</span><b>{currency(order.total)}</b><button className="admin-text-button admin-recent-view" onClick={() => openAdminOrder(order)}>View</button></div>; })}</div> : <p className="admin-empty">New orders will appear here.</p>}
                </section>
                <section className="admin-panel">
                  <div className="admin-panel-heading"><div><span>INVENTORY</span><h3>Stock watch</h3></div><button className="admin-text-button" onClick={() => { setTab("products"); setStockFilter("low"); }}>View products →</button></div>
                  {stockAttentionProducts.length ? <div className="admin-stock-list">{stockAttentionProducts.slice(0, 5).map((product) => <div key={product.id}><span>{product.name}</span><b className={Number(product.stock) === 0 ? "out" : ""}>{Number(product.stock) === 0 ? "Out of stock" : `${product.stock} left`}</b></div>)}</div> : <p className="admin-empty">No low-stock products to review.</p>}
                </section>
              </div>
            </section>}

            {tab === "products" && <section className="admin-view">
              <div className="admin-section-heading"><div><span>CATALOG</span><h2>Products <small>{products.length}</small></h2></div><div className="admin-header-actions">
                <a className="secondary-button" href="/product-import-template.csv" download>Download CSV template</a>
                <label className="secondary-button admin-import-button">{importing ? "Importing…" : "Import CSV"}<input type="file" accept=".csv,text/csv" onChange={importProducts} disabled={importing} /></label>
                <button className="primary-button" onClick={startNewProduct}>＋ Add product</button>
              </div></div>
              {productEditorOpen && <form className="admin-panel admin-product-editor" onSubmit={saveProduct}>
                <div className="admin-panel-heading"><div><span>{editingProduct ? "UPDATE ITEM" : "NEW ITEM"}</span><h3>{editingProduct ? "Edit product" : "Add a product"}</h3></div><button type="button" className="admin-icon-button" onClick={() => { setProductEditorOpen(false); setEditingProduct(null); }}>×</button></div>
                <div className="admin-form-grid">
                  <label>Product name<input value={productForm.name} onChange={(event) => setProductForm({ ...productForm, name: event.target.value })} required /></label>
                  <label>Category<select value={productForm.category} onChange={(event) => setProductForm({ ...productForm, category: event.target.value })} required><option value="">Choose category</option>{categories.map((category) => <option key={category.id} value={category.name}>{category.name}</option>)}</select></label>
                  <label>Price (₹)<input type="number" min="0.01" step="0.01" value={productForm.price} onChange={(event) => setProductForm({ ...productForm, price: event.target.value })} required /></label>
                  <label>Stock quantity<input type="number" min="0" step="1" value={productForm.stock} onChange={(event) => setProductForm({ ...productForm, stock: event.target.value })} required /></label>
                  <label>Discount (%)<input type="number" min="0" max="100" step="1" value={productForm.discount} onChange={(event) => setProductForm({ ...productForm, discount: event.target.value })} /></label>
                  <label>Image URL or filename<input value={productForm.image} onChange={(event) => setProductForm({ ...productForm, image: event.target.value })} placeholder="https://… or product.jpg" /></label>
                  <label className="admin-form-wide">Description<textarea value={productForm.description} onChange={(event) => setProductForm({ ...productForm, description: event.target.value })} /></label>
                  <div className="admin-specification-editor admin-form-wide">
                    <div className="admin-specification-heading"><strong>Product specifications</strong><span>Add details such as brand, model, display, memory, or colour.</span></div>
                    {productForm.specifications.map((specification, index) => <div className="admin-specification-row" key={index}>
                      <label>Specification<input value={specification.name} onChange={(event) => setProductForm((current) => ({ ...current, specifications: current.specifications.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item) }))} placeholder="e.g. Brand" /></label>
                      <label>Value<input value={specification.value} onChange={(event) => setProductForm((current) => ({ ...current, specifications: current.specifications.map((item, itemIndex) => itemIndex === index ? { ...item, value: event.target.value } : item) }))} placeholder="e.g. ASUS" /></label>
                      <button type="button" className="admin-remove-specification" onClick={() => setProductForm((current) => ({ ...current, specifications: current.specifications.filter((_item, itemIndex) => itemIndex !== index) }))}>Remove</button>
                    </div>)}
                    <button type="button" className="secondary-button admin-add-specification" onClick={() => setProductForm((current) => ({ ...current, specifications: [...current.specifications, { name: "", value: "" }] }))}>＋ Add specification</button>
                  </div>
                </div>
                <div className="admin-editor-actions"><button type="button" className="secondary-button" onClick={() => { setProductEditorOpen(false); setEditingProduct(null); }}>Cancel</button><button className="primary-button" disabled={saving}>{saving ? "Saving…" : editingProduct ? "Save changes" : "Create product"}</button></div>
              </form>}
              <div className="admin-toolbar">
                <label className="admin-search"><span>⌕</span><input aria-label="Search products" placeholder="Search products…" value={productSearch} onChange={(event) => setProductSearch(event.target.value)} /></label>
                <select aria-label="Filter by category" value={productCategory} onChange={(event) => setProductCategory(event.target.value)}><option value="">All categories</option>{categories.map((category) => <option key={category.id} value={category.name}>{category.name}</option>)}</select>
                <select aria-label="Filter by stock" value={stockFilter} onChange={(event) => setStockFilter(event.target.value)}><option value="all">Any stock</option><option value="available">In stock</option><option value="low">Low stock (1–5)</option><option value="attention">Low or out (0–5)</option><option value="out">Out of stock</option></select>
              </div>
              <div className="admin-panel admin-table-wrap"><table className="admin-data-table"><thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Inventory</th><th>Discount</th><th>Actions</th></tr></thead><tbody>
                {filteredProducts.map((product) => {
                  const draft = quickProductDrafts[product.id];
                  const values = draft || { price: String(product.price), stock: String(product.stock), discount: String(product.discount || 0) };
                  const hasChanges = draft && (
                    Number(draft.price) !== Number(product.price) ||
                    Number(draft.stock) !== Number(product.stock) ||
                    Number(draft.discount) !== Number(product.discount || 0)
                  );
                  const stock = Number(values.stock);
                  return <tr key={product.id}>
                    <td><div className="admin-product-cell"><Image product={product} /><strong>{product.name}</strong></div></td>
                    <td>{product.category || "—"}</td>
                    <td><label className="admin-inline-control"><span>₹</span><input aria-label={`${product.name} price`} type="number" min="0.01" step="0.01" value={values.price} onChange={(event) => updateQuickProductDraft(product, "price", event.target.value)} disabled={savingQuickProductId === product.id} /></label></td>
                    <td><div className="admin-inline-stock"><input aria-label={`${product.name} stock`} type="number" min="0" step="1" value={values.stock} onChange={(event) => updateQuickProductDraft(product, "stock", event.target.value)} disabled={savingQuickProductId === product.id} /><span className={`admin-stock-badge ${stock === 0 ? "out" : stock <= 5 ? "low" : ""}`}>{stock === 0 ? "Out" : `${values.stock} in stock`}</span></div></td>
                    <td><label className="admin-inline-control"><input aria-label={`${product.name} discount`} type="number" min="0" max="100" step="1" value={values.discount} onChange={(event) => updateQuickProductDraft(product, "discount", event.target.value)} disabled={savingQuickProductId === product.id} /><span>%</span></label></td>
                    <td><div className="admin-row-actions">
                      {hasChanges && <><button className="admin-row-save" onClick={() => saveQuickProduct(product)} disabled={savingQuickProductId !== null}>{savingQuickProductId === product.id ? "Saving…" : "Save values"}</button><button onClick={() => discardQuickProductDraft(product.id)} disabled={savingQuickProductId === product.id}>Cancel</button></>}
                      <button onClick={() => editProduct(product)} disabled={savingQuickProductId === product.id}>Edit details</button><button className="danger" onClick={() => deleteProduct(product.id)} disabled={savingQuickProductId === product.id}>Delete</button>
                    </div></td>
                  </tr>;
                })}
                {!filteredProducts.length && <tr><td className="admin-table-empty" colSpan="6">No products match these filters.</td></tr>}
              </tbody></table></div>
            </section>}

            {tab === "categories" && <section className="admin-view">
              <div className="admin-section-heading"><div><span>CATALOG ORGANIZATION</span><h2>Categories <small>{categories.length}</small></h2></div></div>
              <form className="admin-panel admin-category-form" onSubmit={saveCategory}><div className="admin-panel-heading"><div><span>NEW COLLECTION</span><h3>Create a category</h3></div></div><div className="admin-category-fields"><label>Category name<input value={categoryForm.name} onChange={(event) => setCategoryForm({ ...categoryForm, name: event.target.value })} required /></label><label>Image URL or filename<input value={categoryForm.image} onChange={(event) => setCategoryForm({ ...categoryForm, image: event.target.value })} placeholder="Optional" /></label><button className="primary-button" disabled={saving}>{saving ? "Saving…" : "Add category"}</button></div></form>
              <div className="admin-category-grid">{categories.map((category) => <article className="admin-category-card" key={category.id}><div><span className="admin-category-mark">{category.name.slice(0, 1).toUpperCase()}</span><div><h3>{category.name}</h3><span>{products.filter((product) => product.category === category.name).length} products</span></div></div><button className="admin-row-delete" onClick={() => deleteCategory(category)}>Delete</button></article>)}</div>
              {!categories.length && <div className="admin-panel admin-empty">No categories have been created yet.</div>}
            </section>}

            {tab === "brands" && <section className="admin-view">
              <div className="admin-section-heading"><div><span>STOREFRONT IDENTITY</span><h2>Brands <small>{brands.length}</small></h2></div><p className="admin-order-review-note">Manage the logos shown in the scrolling strip and the homepage brand collection.</p></div>
              <form className="admin-panel admin-brand-form" onSubmit={saveBrand}>
                <div className="admin-panel-heading"><div><span>{editingBrand ? "EDIT BRAND" : "NEW BRAND"}</span><h3>{editingBrand ? `Update ${editingBrand.name}` : "Add a brand"}</h3></div></div>
                <div className="admin-brand-fields">
                  <label>Brand name<input value={brandForm.name} onChange={(event) => setBrandForm({ ...brandForm, name: event.target.value })} required /></label>
                  <label>Logo URL or public path<input value={brandForm.logoUrl} onChange={(event) => setBrandForm({ ...brandForm, logoUrl: event.target.value })} placeholder="/images/brands/logo.png" required={!brandLogoFile} /></label>
                  <label>Upload a logo<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setBrandLogoFile(event.target.files?.[0] || null)} /><small>PNG, JPG, or WebP · up to 3 MB. Uploading a file replaces the URL.</small></label>
                  <label>Display order<input type="number" min="0" step="1" value={brandForm.sortOrder} onChange={(event) => setBrandForm({ ...brandForm, sortOrder: event.target.value })} required /></label>
                  <label className="admin-brand-active"><input type="checkbox" checked={brandForm.isActive} onChange={(event) => setBrandForm({ ...brandForm, isActive: event.target.checked })} /> Show this brand on the storefront</label>
                  <div className="admin-brand-form-actions"><button className="primary-button" disabled={saving}>{saving ? "Saving…" : editingBrand ? "Save brand" : "Add brand"}</button>{editingBrand && <button type="button" className="admin-row-delete" onClick={resetBrandForm} disabled={saving}>Cancel</button>}</div>
                </div>
              </form>
              <div className="admin-brand-grid">{brands.map((brand) => <article className="admin-brand-card" key={brand.id}>
                <img src={brandLogoSource(brand.logo_url)} alt="" />
                <div className="admin-brand-card-info"><h3>{brand.name}</h3><span>{brand.is_active ? "Visible on storefront" : "Hidden from storefront"} · Order {brand.sort_order}</span></div>
                <div className="admin-row-actions"><button onClick={() => editBrand(brand)}>Edit</button><button onClick={() => toggleBrandVisibility(brand)}>{brand.is_active ? "Hide" : "Show"}</button><button className="danger" onClick={() => deleteBrand(brand)}>Delete</button></div>
              </article>)}</div>
              {!brands.length && <div className="admin-panel admin-empty">No brands yet. Add your first brand above.</div>}
            </section>}

            {tab === "banners" && <section className="admin-view">
              <div className="admin-section-heading"><div><span>HOMEPAGE CONTENT</span><h2>Banners <small>{banners.length}</small></h2></div><p className="admin-order-review-note">Add image-only slides, set where each image links, and manage its visibility and order.</p></div>
              <form className="admin-panel admin-banner-form" onSubmit={saveBanner}>
                <div className="admin-panel-heading"><div><span>{editingBanner ? "EDIT SLIDE" : "NEW SLIDE"}</span><h3>{editingBanner ? "Update homepage banner" : "Create a homepage banner"}</h3></div></div>
                <div className="admin-banner-fields">
                  <label>Image URL or public path<input value={bannerForm.imageUrl} onChange={(event) => setBannerForm({ ...bannerForm, imageUrl: event.target.value })} placeholder="/images/promotion.jpg or https://…" required /><small>Shown full-width without cropping. Use a wide banner image from this site or a public HTTPS URL.</small></label>
                  <label>Click destination<select value={bannerForm.targetUrl} onChange={(event) => setBannerForm({ ...bannerForm, targetUrl: event.target.value })} required>{!bannerDestinations.some((destination) => destination.path === bannerForm.targetUrl) && <option value={bannerForm.targetUrl}>Current destination: {bannerForm.targetUrl}</option>}{bannerDestinations.map((destination) => <option value={destination.path} key={destination.path}>{destination.label}</option>)}</select></label>
                  <label>Display order<input type="number" min="0" step="1" value={bannerForm.sortOrder} onChange={(event) => setBannerForm({ ...bannerForm, sortOrder: event.target.value })} required /></label>
                  <label className="admin-banner-active"><input type="checkbox" checked={bannerForm.isActive} onChange={(event) => setBannerForm({ ...bannerForm, isActive: event.target.checked })} /> Show on homepage</label>
                  <div className="admin-banner-form-actions"><button className="primary-button" disabled={saving}>{saving ? "Saving…" : editingBanner ? "Save banner" : "Add banner"}</button>{editingBanner && <button type="button" className="admin-row-delete" onClick={resetBannerForm} disabled={saving}>Cancel</button>}</div>
                </div>
              </form>
              <div className="admin-banner-grid">{banners.map((banner) => <article className="admin-banner-card" key={banner.id}>
                <img src={banner.image_url} alt="" />
                <div className="admin-banner-preview"><span>{banner.is_active ? "Live on homepage" : "Hidden"}</span><strong>Destination</strong><small>{banner.target_url}</small><small>Slide {banner.sort_order + 1}</small></div>
                <div className="admin-banner-meta"><div className="admin-row-actions"><button onClick={() => editBanner(banner)}>Edit</button><button onClick={() => toggleBannerVisibility(banner)}>{banner.is_active ? "Hide" : "Show"}</button><button className="danger" onClick={() => deleteBanner(banner)}>Delete</button></div></div>
              </article>)}</div>
              {!banners.length && <div className="admin-panel admin-empty">No banners configured. Add your first homepage slide above.</div>}
            </section>}

            {tab === "orders" && <section className="admin-view">
              <div className="admin-section-heading"><div><span>PAYMENTS & FULFILMENT</span><h2>Orders <small>{orders.length}</small></h2></div><p className="admin-order-review-note">Verify UPI payments against your bank statement before approving an order.</p></div>
              <div className="admin-order-insights">
                <button className={orderStatus === "payment_review" ? "active" : ""} onClick={() => setOrderStatus("payment_review")}><span>Needs payment review</span><strong>{pendingOrders.length}</strong></button>
                <button className={orderStatus === "paid" ? "active" : ""} onClick={() => setOrderStatus("paid")}><span>Payment verified</span><strong>{verifiedPaymentOrders.length}</strong></button>
                <button className={orderStatus === "fulfillment" ? "active" : ""} onClick={() => setOrderStatus("fulfillment")}><span>In fulfilment</span><strong>{fulfillmentOrders.length}</strong></button>
                <button className={orderStatus === "Delivered" ? "active" : ""} onClick={() => setOrderStatus("Delivered")}><span>Delivered</span><strong>{deliveredOrders.length}</strong></button>
              </div>
              <div className="admin-toolbar"><label className="admin-search"><span>⌕</span><input aria-label="Search orders" placeholder="Search order, customer, address or UTR…" value={orderSearch} onChange={(event) => setOrderSearch(event.target.value)} /></label><select aria-label="Filter orders" value={orderStatus} onChange={(event) => setOrderStatus(event.target.value)}><option value="">All orders</option><option value="payment_review">Needs payment review</option><option value="paid">Payment verified</option><option value="fulfillment">In fulfilment</option>{["Payment Submitted", "Payment Verified", "Order Placed", "Shipped", "Delivered", "Cancelled"].map((status) => <option key={status}>{status}</option>)}</select></div>
              <div className="admin-order-grid">{filteredOrders.map((order) => {
                const customer = customerById.get(order.user_id);
                const verifier = order.payment_verified_by ? customerById.get(order.payment_verified_by) : null;
                const paymentVerified = isOrderPaymentVerified(order);
                const nextStatuses = orderStatusTransitions[order.status] || [];
                return <article className="admin-order-card" key={order.id}>
                  <div className="admin-order-top"><div><span>ORDER</span><h3>{order.order_number}</h3><small>{new Date(order.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</small></div><div className="admin-order-total"><span className={`admin-order-status-pill ${paymentVerified ? "verified" : "pending"}`}>{order.status}</span><strong>{currency(order.total)}</strong></div></div>
                  <div className="admin-order-customer"><span className="admin-order-customer-icon">{(customer?.name || customer?.email || "C").slice(0, 1).toUpperCase()}</span><div><strong>{customer?.name || "Customer"}</strong><span>{customer?.email || customer?.phone || "Contact information unavailable"}</span></div></div>
                  <div className="admin-order-items">{(order.order_items || []).map((item) => <div key={item.id}><span>{item.name} × {item.quantity}</span><b>{currency(Number(item.price) * Number(item.quantity))}</b></div>)}</div>
                  <div className="admin-order-details"><div><span>DELIVERY ADDRESS</span><p>{order.address || "No delivery address"}</p></div><div><span>{order.payment_method || "Payment"} REFERENCE</span><p className="admin-order-reference">{order.payment_reference || "Not provided"}</p></div></div>
                  <div className="admin-order-payment-state"><span className={`admin-payment-state ${paymentVerified ? "verified" : "pending"}`}>{paymentVerified ? "Payment verified" : "Payment not verified"}</span>{order.payment_verified_at && <small>Verified {new Date(order.payment_verified_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}{verifier ? ` by ${verifier.name || verifier.email}` : ""}</small>}</div>
                  {order.whatsapp_notification_status && <div className="admin-order-whatsapp"><span className={`admin-whatsapp-state ${notificationSettings.whatsapp_enabled ? order.whatsapp_notification_status : "disabled"}`}>WhatsApp alert: {notificationSettings.whatsapp_enabled ? order.whatsapp_notification_status : "disabled"}</span>{notificationSettings.whatsapp_enabled && ["failed", "pending"].includes(order.whatsapp_notification_status) && <button type="button" className="admin-text-button" onClick={() => retryOrderWhatsAppAlert(order)} disabled={notificationRetryOrderId === order.id}>{notificationRetryOrderId === order.id ? "Retrying…" : "Send / retry alert"}</button>}{order.whatsapp_notified_at && <small>{new Date(order.whatsapp_notified_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</small>}</div>}
                  <div className="admin-order-actions">
                    <button className="secondary-button admin-invoice-button" onClick={() => setInvoiceOrderId(order.id)}>View bill</button>
                    {order.status === "Payment Submitted" ? order.payment_reference?.trim()
                      ? <button className="primary-button admin-verify-payment" onClick={() => { setPaymentVerificationError(""); setPaymentVerificationOrderId(order.id); }} disabled={processingOrderId === order.id}>Verify payment</button>
                      : <span className="admin-payment-warning">Add the customer’s UPI reference before verification.</span>
                      : null}
                    {nextStatuses.length > 0 && <label className="admin-order-status">Update fulfilment<select value={order.status} disabled={processingOrderId === order.id} onChange={(event) => updateOrder(order, event.target.value)}><option value={order.status}>{order.status}</option>{nextStatuses.map((status) => <option key={status}>{status}</option>)}</select></label>}
                  </div>
                </article>;
              })}</div>
              {!filteredOrders.length && <div className="admin-panel admin-empty">No orders match your search.</div>}
            </section>}

            {tab === "customers" && <section className="admin-view">
              <div className="admin-section-heading"><div><span>PEOPLE</span><h2>Customers <small>{users.length}</small></h2></div></div>
              <div className="admin-toolbar"><label className="admin-search"><span>⌕</span><input aria-label="Search customers" placeholder="Search name, email or city…" value={userSearch} onChange={(event) => setUserSearch(event.target.value)} /></label></div>
              <div className="admin-panel admin-table-wrap"><table className="admin-data-table"><thead><tr><th>Customer</th><th>Contact</th><th>Location</th><th>Joined</th><th>Access</th></tr></thead><tbody>
                {filteredUsers.map((user) => <tr key={user.id}><td><div className="admin-customer-cell"><span>{(user.name || user.email || "?").slice(0, 1).toUpperCase()}</span><strong>{user.name || "New customer"}</strong></div></td><td>{user.email || user.phone || "—"}</td><td>{[user.city, user.state].filter(Boolean).join(", ") || "—"}</td><td>{user.created_at ? new Date(user.created_at).toLocaleDateString("en-IN") : "—"}</td><td><span className={`admin-access-badge ${user.is_admin ? "staff" : ""}`}>{user.is_admin ? "Admin" : "Customer"}</span></td></tr>)}
                {!filteredUsers.length && <tr><td className="admin-table-empty" colSpan="5">No customers match your search.</td></tr>}
              </tbody></table></div>
            </section>}

            {tab === "settings" && <section className="admin-view">
              <div className="admin-section-heading"><div><span>STORE OPERATIONS</span><h2>Settings</h2></div><p className="admin-order-review-note">Manage public store details and checkout rules. Changes to shipping and tax apply to new orders.</p></div>
              <div className="admin-settings-grid">
                <form className="admin-panel admin-settings-form" onSubmit={saveStoreSettings}>
                  <div className="admin-panel-heading"><div><span>STORE PROFILE</span><h3>Storefront and contact</h3></div></div>
                  <label>Store name<input value={storeSettingsForm.store_name} maxLength="120" onChange={(event) => setStoreSettingsForm({ ...storeSettingsForm, store_name: event.target.value })} required /></label>
                  <label>Logo URL or site path<input value={storeSettingsForm.logo_url} onChange={(event) => setStoreSettingsForm({ ...storeSettingsForm, logo_url: event.target.value })} placeholder="/images/findmygears-logo.png" required /></label>
                  <div className="admin-settings-field-row"><label>Support email<input type="email" value={storeSettingsForm.support_email} onChange={(event) => setStoreSettingsForm({ ...storeSettingsForm, support_email: event.target.value })} /></label><label>Support phone<input type="tel" value={storeSettingsForm.support_phone} onChange={(event) => setStoreSettingsForm({ ...storeSettingsForm, support_phone: event.target.value })} /></label></div>
                  <div className="admin-settings-field-row"><label>UPI ID<input value={storeSettingsForm.upi_id} onChange={(event) => setStoreSettingsForm({ ...storeSettingsForm, upi_id: event.target.value })} placeholder="merchant@bank" /></label><label>UPI payee name<input value={storeSettingsForm.upi_payee_name} onChange={(event) => setStoreSettingsForm({ ...storeSettingsForm, upi_payee_name: event.target.value })} /></label></div>
                  <div className="admin-settings-field-row"><label>Shipping fee (₹)<input type="number" min="0" step="0.01" value={storeSettingsForm.shipping_fee} onChange={(event) => setStoreSettingsForm({ ...storeSettingsForm, shipping_fee: event.target.value })} required /></label><label>Free shipping from (₹)<input type="number" min="0" step="0.01" value={storeSettingsForm.free_shipping_threshold} onChange={(event) => setStoreSettingsForm({ ...storeSettingsForm, free_shipping_threshold: event.target.value })} placeholder="No threshold" /></label></div>
                  <label>Tax rate (%)<input type="number" min="0" max="100" step="0.01" value={storeSettingsForm.tax_rate} onChange={(event) => setStoreSettingsForm({ ...storeSettingsForm, tax_rate: event.target.value })} required /><small>Applied to the items subtotal and added to the order total. Set to 0 when tax is not applicable; confirm local tax rules with your accountant.</small></label>
                  <button className="primary-button" type="submit" disabled={saving}>{saving ? "Saving…" : "Save store settings"}</button>
                </form>

                <div className="admin-settings-side">
                  <form className="admin-panel admin-settings-form" onSubmit={saveNotificationSettings}>
                    <div className="admin-panel-heading"><div><span>ORDER ALERTS</span><h3>WhatsApp notifications</h3></div><span className={`admin-access-badge ${notificationSettings.whatsapp_enabled ? "staff" : ""}`}>{notificationSettings.whatsapp_enabled ? "Enabled" : "Disabled"}</span></div>
                    <label className="admin-settings-checkbox"><input type="checkbox" checked={notificationSettingsForm.whatsapp_enabled} onChange={(event) => setNotificationSettingsForm({ ...notificationSettingsForm, whatsapp_enabled: event.target.checked })} /> Send new-order alerts to WhatsApp</label>
                    <label>Admin WhatsApp number<input type="tel" inputMode="tel" value={notificationSettingsForm.whatsapp_admin_phone} onChange={(event) => setNotificationSettingsForm({ ...notificationSettingsForm, whatsapp_admin_phone: event.target.value })} placeholder="+91 98765 43210" /><small>Include the country calling code. Only admins can view this number.</small></label>
                    <div className="admin-settings-notice">WhatsApp API credentials must remain in Netlify’s server-side environment variables. Order confirmation emails are managed separately in Supabase Auth.</div>
                    <button className="primary-button" type="submit" disabled={saving}>{saving ? "Saving…" : "Save notification settings"}</button>
                  </form>
                  <section className="admin-panel admin-settings-form">
                    <div className="admin-panel-heading"><div><span>ACCOUNT SECURITY</span><h3>Admin access and CAPTCHA</h3></div></div>
                    <p>Admin access is controlled by the protected <code>profiles.is_admin</code> role. Customers cannot grant themselves admin access.</p>
                    <p>Cloudflare Turnstile is required for email sign-in, sign-up, and password reset. Configure the public site key in <code>VITE_TURNSTILE_SITE_KEY</code> and the private secret in Supabase Auth’s Bot and Abuse Protection settings.</p>
                    <p>Google sign-in, checkout, and product reviews do not use CAPTCHA. Keep the Supabase service-role key and WhatsApp access token in Netlify server-side variables only.</p>
                  </section>
                </div>
              </div>
            </section>}
          </>}
        </section>
      </div>
      {invoiceOrderId && (() => {
        const order = orders.find((item) => item.id === invoiceOrderId);
        if (!order) return null;
        const customer = customerById.get(order.user_id);
        return <OrderInvoice order={order} customer={customer} storeSettings={storeSettings} onClose={() => setInvoiceOrderId(null)} />;
      })()}
      {paymentVerificationOrderId && (() => {
        const order = orders.find((item) => item.id === paymentVerificationOrderId);
        if (!order) return null;
        return <PaymentVerificationDialog
          order={order}
          customer={customerById.get(order.user_id)}
          error={paymentVerificationError}
          saving={processingOrderId === order.id}
          onClose={() => {
            if (processingOrderId !== order.id) {
              setPaymentVerificationOrderId(null);
              setPaymentVerificationError("");
            }
          }}
          onConfirm={() => verifyPayment(order)}
        />;
      })()}
    </main>
  );
}

function PaymentVerificationDialog({ order, customer, error, saving, onClose, onConfirm }) {
  const [confirmed, setConfirmed] = useState(false);
  useEffect(() => setConfirmed(false), [order.id]);

  return (
    <div className="payment-verification-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !saving) onClose();
    }}>
      <section className="payment-verification-dialog" role="dialog" aria-modal="true" aria-labelledby="payment-verification-title">
        <button className="payment-verification-close" type="button" onClick={onClose} disabled={saving} aria-label="Close payment verification">×</button>
        <span className="payment-verification-icon">✓</span>
        <span className="eyebrow">ADMIN PAYMENT REVIEW</span>
        <h2 id="payment-verification-title">Verify this payment?</h2>
        <p>Compare the submitted transaction with your bank or UPI statement before confirming.</p>
        <div className="payment-verification-details">
          <div><span>Order</span><strong>{order.order_number}</strong></div>
          <div><span>Customer</span><strong>{customer?.name || "Name unavailable"}{customer?.email ? ` · ${customer.email}` : ""}</strong></div>
          <div><span>Amount to verify</span><strong>{currency(order.total)}</strong></div>
          <div><span>UPI reference</span><strong>{order.payment_reference}</strong></div>
        </div>
        <label className="payment-verification-check"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} disabled={saving} /><span>I have confirmed this payment in the bank or UPI dashboard.</span></label>
        {error && <p className="payment-verification-error" role="alert">{error}</p>}
        <div className="payment-verification-actions">
          <button type="button" className="secondary-button" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="button" className="primary-button" onClick={onConfirm} disabled={!confirmed || saving}>{saving ? "Verifying…" : "Confirm payment"}</button>
        </div>
      </section>
    </div>
  );
}

function OrderInvoice({ order, customer, storeSettings, onClose }) {
  const items = order.order_items || [];
  const itemsTotal = items.reduce((sum, item) => sum + Number(item.price) * Number(item.quantity), 0);
  const subtotal = Number(order.subtotal ?? itemsTotal);
  const shippingFee = Number(order.shipping_fee || 0);
  const taxAmount = Number(order.tax_amount || 0);
  const invoiceDate = order.created_at
    ? new Date(order.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" })
    : "—";
  const paymentVerified = isOrderPaymentVerified(order);

  return (
    <div className="admin-invoice-backdrop">
      <section className="admin-invoice-dialog" role="dialog" aria-modal="true" aria-label={`Bill for order ${order.order_number}`}>
        <div className="admin-invoice-toolbar"><strong>Bill preview</strong><div><button className="secondary-button" onClick={onClose}>Close</button><button className="primary-button" onClick={() => window.print()}>Print / Save PDF</button></div></div>
        <article className="admin-invoice-paper">
          <header className="invoice-header">
            <div><img className="invoice-brand-logo" src={storeSettings.logo_url || defaultStoreSettings.logo_url} alt={storeSettings.store_name || defaultStoreSettings.store_name} /><p>Order bill</p></div>
            <div className="invoice-number"><span>INVOICE / ORDER NUMBER</span><strong>{order.order_number || `ORD-${order.id}`}</strong><small>Order date: {invoiceDate}</small></div>
          </header>
          <div className="invoice-parties">
            <section><span className="invoice-label">BILLED TO</span><strong>{customer?.name || "Customer"}</strong><p>{customer?.email || "—"}{customer?.phone ? ` · ${customer.phone}` : ""}</p></section>
            <section><span className="invoice-label">DELIVERY ADDRESS</span><p>{order.address || "No delivery address provided"}</p></section>
          </div>
          <div className="invoice-payment-meta">
            <div><span>Payment method</span><strong>{order.payment_method || "—"}</strong></div>
            <div><span>Payment reference</span><strong>{order.payment_reference || "—"}</strong></div>
            <div><span>Payment status</span><strong className={paymentVerified ? "paid" : "unpaid"}>{paymentVerified ? "Verified" : "Awaiting verification"}</strong></div>
            <div><span>Order status</span><strong>{order.status}</strong></div>
          </div>
          <table className="invoice-items-table">
            <thead><tr><th>Item description</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead>
            <tbody>{items.map((item) => <tr key={item.id}><td>{item.name}</td><td>{item.quantity}</td><td>{currency(item.price)}</td><td>{currency(Number(item.price) * Number(item.quantity))}</td></tr>)}</tbody>
          </table>
          <div className="invoice-totals"><div><span>Items subtotal</span><strong>{currency(subtotal)}</strong></div><div><span>Shipping</span><strong>{shippingFee ? currency(shippingFee) : "Free"}</strong></div><div><span>Tax</span><strong>{currency(taxAmount)}</strong></div><div className="invoice-grand-total"><span>Order total</span><strong>{currency(order.total)}</strong></div></div>
          <footer className="invoice-footer"><strong>Thank you for shopping with {storeSettings.store_name || defaultStoreSettings.store_name}.</strong><span>{storeSettings.support_email || storeSettings.support_phone ? `Support: ${[storeSettings.support_email, storeSettings.support_phone].filter(Boolean).join(" · ")}` : "This bill reflects the order details and amounts stored by the store."}</span></footer>
        </article>
      </section>
    </div>
  );
}

function AdminAccessPage({ session, storeSettings }) {
  const [message, setMessage] = useState("");
  async function signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) setMessage(`Could not sign out: ${error.message}`);
  }
  return (
    <main className="page admin-access-page">
      <div className="admin-access-card">
        <Link className="admin-brand" to="/" aria-label={`${storeSettings.store_name || defaultStoreSettings.store_name} storefront`}><img src={storeSettings.logo_url || defaultStoreSettings.logo_url} alt={storeSettings.store_name || defaultStoreSettings.store_name} /></Link>
        <span className="eyebrow">Store management</span>
        <h1>Admin panel</h1>
        {!session ? (
          <>
            <p>Sign in with your admin account to manage products, orders, customers, and store settings.</p>
            <Link className="primary-button" to="/admin/login">Admin sign in</Link>
          </>
        ) : (
          <>
            <p>This account is not authorized to access store administration. Contact the project owner if you need admin access.</p>
            {message && <p className="form-error" role="alert">{message}</p>}
            <div className="admin-access-actions"><Link className="secondary-button" to="/account">Back to account</Link><button className="primary-button" type="button" onClick={signOut}>Sign out</button></div>
          </>
        )}
      </div>
    </main>
  );
}

function LegalPage({ eyebrow, title, intro, sections }) {
  return (
    <main className="page legal-page">
      <header className="legal-heading">
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p>{intro}</p>
        <small>Last updated: December 8, 2026</small>
      </header>
      <div className="legal-sections">
        {sections.map((section) => (
          <section key={section.title}>
            <h2>{section.title}</h2>
            {section.content.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          </section>
        ))}
      </div>
    </main>
  );
}

function TermsAndConditionsPage() {
  return (
    <LegalPage
      eyebrow="STORE POLICIES"
      title="Terms & Conditions"
      intro="These terms explain the basic rules for browsing and ordering from FindmyGears. Please review them before placing an order."
      sections={[
        {
          title: "Using the store",
          content: [
            "By using this website, you agree to use it lawfully and provide accurate information when creating an account or placing an order. Keep your sign-in details secure and tell us if you believe your account has been used without permission.",
          ],
        },
        {
          title: "Products, prices, and availability",
          content: [
            "We work to keep product descriptions, specifications, images, prices, discounts, and stock information current. Product appearance may vary by display, and availability can change before an order is accepted.",
            "The amount shown at checkout is the amount submitted with your order. Any applicable taxes, delivery charges, or other fees should be shown before you place the order.",
          ],
        },
        {
          title: "Orders and payment",
          content: [
            "Submitting an order is a request to purchase the listed items; an order may need review for stock, pricing, or payment-reference accuracy. If an order cannot be fulfilled after payment has been received, the store will contact you about the next steps.",
            "Where UPI payment is offered, the payment reference you submit is used for manual review. An order is not marked as paid until the store verifies the payment. Do not share your UPI PIN, password, or one-time passcode with anyone.",
          ],
        },
        {
          title: "Delivery, cancellation, and returns",
          content: [
            "Provide a complete and accurate delivery address. Delivery estimates are approximate and may change because of stock, courier, or other circumstances outside the store’s control.",
            "Cancellation, return, replacement, and refund requests are handled under the policy applicable to the item and order, together with applicable consumer-protection requirements. Contact the store through its customer-support channel before sending an item back.",
          ],
        },
        {
          title: "Reviews and account activity",
          content: [
            "Reviews should be based on genuine experience and must not contain unlawful, misleading, abusive, or private information. The store may moderate or remove content that violates these terms.",
            "Do not attempt to disrupt the website, access another person’s account, submit fraudulent orders, or misuse store content or services.",
          ],
        },
        {
          title: "Changes and questions",
          content: [
            "These terms may be updated as the store or its services change. The latest version will be published on this page. For questions about an order or these terms, contact the FindmyGears store operator through the customer-support channel used for your order.",
          ],
        },
      ]}
    />
  );
}

function PrivacyPolicyPage() {
  return (
    <LegalPage
      eyebrow="YOUR INFORMATION"
      title="Privacy Policy"
      intro="This page describes the information FindmyGears uses to operate the storefront, accounts, and orders."
      sections={[
        {
          title: "Information we use",
          content: [
            "Depending on how you use the store, information may include your name, email address, phone number, delivery address, account details, cart and wishlist items, product reviews, order contents, and payment reference that you submit.",
            "The website also processes information needed to keep the service working, such as sign-in/session data and basic technical request information.",
          ],
        },
        {
          title: "How information is used",
          content: [
            "Information is used to manage accounts, prepare and deliver orders, review payment references, provide order support, maintain wishlists and reviews, protect the store, and improve its operation.",
          ],
        },
        {
          title: "Payments and service providers",
          content: [
            "UPI payments are completed through the payment application you choose. FindmyGears stores the order and payment reference you submit for manual review; it does not collect your UPI PIN or payment-app password.",
            "The store uses Supabase for account authentication and database services. Cloudflare Turnstile is used on email sign-in, registration, and password reset to help prevent automated abuse; Cloudflare may process browser and technical request information for that purpose. If admin WhatsApp order alerts are enabled, a limited order summary may be sent through Meta’s WhatsApp service to the store administrator. Those alerts are not sent to customers.",
          ],
        },
        {
          title: "Storage, security, and retention",
          content: [
            "Account and order information is stored to provide the service and maintain order records. Information is retained for as long as needed for these purposes and applicable record-keeping requirements.",
            "Reasonable safeguards are used to protect information, but no internet service can guarantee absolute security. Use a strong password and sign out on shared devices.",
          ],
        },
        {
          title: "Your choices and requests",
          content: [
            "You can update profile information from your account. For questions or requests to access, correct, or delete information, contact the FindmyGears store operator through the customer-support channel used for your order. Some order records may need to be retained for operational or legal reasons.",
          ],
        },
        {
          title: "Policy updates",
          content: [
            "This policy may change as store features or legal requirements change. The current version and its update date will be shown on this page.",
          ],
        },
      ]}
    />
  );
}

function Footer({ storeSettings }) {
  return (
    <footer className="store-footer">
      <Link className="logo" to="/" aria-label={`${storeSettings.store_name || defaultStoreSettings.store_name} home`}><img src={storeSettings.logo_url || defaultStoreSettings.logo_url} alt={storeSettings.store_name || defaultStoreSettings.store_name} /></Link>
      <p>Modern shopping, thoughtfully simple.</p>
      {(storeSettings.support_email || storeSettings.support_phone) && <p className="store-footer-contact">{storeSettings.support_email && <a href={`mailto:${storeSettings.support_email}`}>{storeSettings.support_email}</a>}{storeSettings.support_email && storeSettings.support_phone && " · "}{storeSettings.support_phone && <a href={`tel:${storeSettings.support_phone}`}>{storeSettings.support_phone}</a>}</p>}
      <nav aria-label="Store links"><Link to="/">Shop</Link><Link to="/account">Account</Link><Link to="/orders">Orders</Link><Link to="/terms-and-conditions">Terms &amp; Conditions</Link><Link to="/privacy-policy">Privacy Policy</Link></nav>
    </footer>
  );
}

export default App;

function Header({ query, setQuery, session, categories, cartCount, wishlistCount, storeSettings }) {
  const navigate = useNavigate();
  function submitSearch(event) {
    event.preventDefault();
    const term = query.trim();
    if (term) navigate(`/search?q=${encodeURIComponent(term)}`);
    else navigate("/search");
  }
  return (
    <>
      <header className="header">
        <Link className="logo" to="/" aria-label={`${storeSettings.store_name || defaultStoreSettings.store_name} home`}><img src={storeSettings.logo_url || defaultStoreSettings.logo_url} alt={storeSettings.store_name || defaultStoreSettings.store_name} /></Link>
        <form className="search" role="search" onSubmit={submitSearch}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
          <input aria-label="Search products" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search phones, laptops, appliances…" />
          <button type="submit" aria-label="Submit search">Search</button>
        </form>
        <nav className="header-actions">
          <Link to="/wishlist" aria-label="Wishlist">
            <svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z"/></svg>
            <span>Wishlist</span>{wishlistCount > 0 && <b>{wishlistCount}</b>}
          </Link>
          <Link to="/cart" aria-label="Cart">
            <svg viewBox="0 0 24 24"><circle cx="9" cy="20" r="1"/><circle cx="20" cy="20" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h7.72a2 2 0 0 0 2-1.61L21 6H6"/></svg>
            <span>Cart</span>{cartCount > 0 && <b>{cartCount}</b>}
          </Link>
          <Link className="account-link" to={session ? "/account" : "/login"}>
            <svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>
            <span>{session ? "Account" : "Login"}</span>
          </Link>
        </nav>
      </header>
      <nav className="category-nav" aria-label="Shop categories">
        <Link className="all-categories" to="/categories">☰ <span>All categories</span></Link>
        {categories.map((category) => <Link key={category.id} to={`/category/${encodeURIComponent(category.name)}`}>{category.name}</Link>)}
        <Link className="nav-deals" to="/deals">Today’s deals</Link>
      </nav>
    </>
  );
}

function BrandMarquee({ brands }) {
  return (
    <section className="brand-marquee" aria-label="Featured brands">
      <div className="brand-marquee-track">
        {[false, true].map((duplicate) => (
          <div className="brand-marquee-group" aria-hidden={duplicate} key={String(duplicate)}>
            {brands.map((brand) => (
              <Link
                className="brand-marquee-item"
                to={`/brand/${encodeURIComponent(brand.name)}`}
                aria-label={`Shop ${brand.name}`}
                tabIndex={duplicate ? -1 : undefined}
                key={`${brand.name}-${duplicate}`}
              >
                <img src={brandLogoSource(brand.logo_url)} alt={duplicate ? "" : brand.name} />
              </Link>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

function Home({ products, categories, brands, banners, addToCart, wishlist, toggleWishlist, loading }) {
  const [heroSlide, setHeroSlide] = useState(0);
  const categoryArtwork = {
    Mobiles: "/images/phone.jpg",
    Appliances: "/images/appliances.jpg",
    Laptops: "/images/laptop.jpg",
    "Home & Furniture": "/images/home.jpg",
    "Clothes & Fashion": "/images/fashion.jpg",
    Electronics: "/images/electronics.jpg",
    Books: "/images/books.jpg",
  };
  const categoryPath = (pattern, fallbackQuery) => {
    const category = categories.find((item) => pattern.test(item.name));
    return category ? `/category/${encodeURIComponent(category.name)}` : `/search?q=${encodeURIComponent(fallbackQuery)}`;
  };
  const fallbackSlides = defaultHeroSlides.map((slide, index) => index === 1
    ? { ...slide, target: categoryPath(/electronic|laptop|mobile/i, "electronics") }
    : index === 2 ? { ...slide, target: categoryPath(/home|furniture|appliance/i, "home") } : slide);
  const heroSlides = banners.length
    ? banners.map((banner) => ({ id: banner.id, image: banner.image_url, target: banner.target_url }))
    : fallbackSlides;
  const discountedProducts = [...products].filter((product) => Number(product.discount) > 0).sort((a, b) => Number(b.discount) - Number(a.discount));
  const electronicsProducts = products.filter((product) => /mobile|phone|laptop|computer|electronics|tv|television|audio/i.test(`${product.category || ""} ${product.name}`));
  const homeProducts = products.filter((product) => /home|furniture|appliance|kitchen/i.test(`${product.category || ""} ${product.name}`));
  const newestProducts = [...products].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  useEffect(() => {
    setHeroSlide((current) => current % heroSlides.length);
  }, [heroSlides.length]);
  useEffect(() => {
    const timer = window.setInterval(() => setHeroSlide((current) => (current + 1) % heroSlides.length), 6500);
    return () => window.clearInterval(timer);
  }, [heroSlides.length]);

  return (
    <main className="home-page">
      <div className="home-content">
      <section className="hero-carousel" aria-label="Featured banners">
        <div className="hero-carousel-track" style={{ transform: `translateX(-${heroSlide * 100}%)` }}>
          {heroSlides.map((slide, index) => (
            <article className="hero-slide hero-image-slide" key={slide.id || `default-${index}`} aria-hidden={index !== heroSlide}>
              <Link className="hero-image-link" to={slide.target} aria-label={`Open featured banner ${index + 1}`} tabIndex={index === heroSlide ? undefined : -1}>
                <img src={slide.image} alt="" />
              </Link>
            </article>
          ))}
        </div>
        <button className="hero-arrow previous" onClick={() => setHeroSlide((heroSlide + heroSlides.length - 1) % heroSlides.length)} aria-label="Previous promotion">‹</button>
        <button className="hero-arrow next" onClick={() => setHeroSlide((heroSlide + 1) % heroSlides.length)} aria-label="Next promotion">›</button>
        <div className="hero-dots" aria-label="Select banner">{heroSlides.map((slide, index) => <button key={slide.id || `default-${index}`} className={index === heroSlide ? "active" : ""} onClick={() => setHeroSlide(index)} aria-label={`Show banner ${index + 1}`} aria-current={index === heroSlide ? "true" : undefined} />)}</div>
      </section>
        <div className="service-highlights">
        <span><b>✓</b> Carefully picked deals</span><i />
        <span><b>↗</b> Easy online shopping</span><i />
        <span><b>♡</b> Brands you know</span><i />
        <span><b>⌂</b> Delivered to your door</span>
        </div>
        {categories.length > 0 && <section className="catalog-section category-feature">
        <div className="section-heading"><div><span>FIND YOUR NEXT FAVOURITE</span><h2>Shop by category</h2></div></div>
        <CarouselRail title="Shop by category" label="Shop categories" className="category-carousel">
          {categories.map((category) => (
            <Link className="category-tile" to={`/category/${encodeURIComponent(category.name)}`} key={category.id || category.name}>
              <span><img src={categoryArtwork[category.name] || "/images/product.png"} alt="" /></span>
              <strong>{category.name}</strong>
            </Link>
          ))}
        </CarouselRail>
        </section>}

        <section className="editorial-banner apple-banner">
        <div><span>MAKE SPACE FOR SOMETHING GREAT</span><h2>Beautifully powerful.<br />Ready for what’s next.</h2><p>Explore standout tech and everyday essentials.</p><Link to={categoryPath(/electronic|laptop|mobile/i, "electronics")}>Explore the edit <b>→</b></Link></div>
        <img src="/images/laptop.jpg" alt="Laptop from the featured collection" />
        </section>

        {loading ? <section className="catalog-section"><div className="section-heading"><div><span>JUST FOR YOU</span><h2>Popular picks</h2></div></div><div className="loading-grid">{[1,2,3,4].map((n) => <div className="skeleton" key={n}></div>)}</div></section> :
        products.length ? <>
          <ProductCarousel eyebrow="HANDPICKED FOR YOU" title="Popular picks" products={products} {...{ addToCart, wishlist, toggleWishlist }} />
          {discountedProducts.length > 0 && <ProductCarousel eyebrow="GOOD FINDS, GREAT PRICES" title="Deals worth a look" products={discountedProducts} {...{ addToCart, wishlist, toggleWishlist }} variant="deal" />}
          <section className="editorial-banner home-banner">
            <div><span>MAKE YOUR SPACE YOURS</span><h2>Small upgrades.<br />Big feel-good energy.</h2><p>Fresh ideas for the spaces you call home.</p><Link to={categoryPath(/home|furniture|appliance/i, "home")}>Discover home picks <b>→</b></Link></div>
            <img src="/images/home.jpg" alt="Warm home inspiration" />
          </section>
          {electronicsProducts.length > 0 && <ProductCarousel eyebrow="TECH THAT FITS YOUR LIFE" title="Explore electronics" products={electronicsProducts} {...{ addToCart, wishlist, toggleWishlist }} />}
          {homeProducts.length > 0 && <ProductCarousel eyebrow="COMFORTS AND CLEVER FINDS" title="Home favourites" products={homeProducts} {...{ addToCart, wishlist, toggleWishlist }} variant="soft" />}
          {newestProducts.length > 0 && <ProductCarousel eyebrow="NEW IN THE STORE" title="Recently added" products={newestProducts} {...{ addToCart, wishlist, toggleWishlist }} />}
          {brands.length > 0 && <section className="catalog-section brand-showcase"><div className="section-heading"><div><span>THE NAMES YOU LOVE</span><h2>Discover leading brands</h2></div></div><CarouselRail title="Leading brands" label="Browse brands" className="brand-carousel">{brands.map((brand) => <Link className="brand-pill" to={`/brand/${encodeURIComponent(brand.name)}`} key={brand.id || brand.name} aria-label={`Shop ${brand.name}`}><img src={brandLogoSource(brand.logo_url)} alt={brand.name} /></Link>)}</CarouselRail></section>}
        </> : <section className="catalog-section" id="shop"><div className="empty-state"><h3>No products found</h3><p>Add your products from the admin panel to fill these collections.</p></div></section>}
      </div>
    </main>
  );
}

function CarouselRail({ children, title, label, className = "" }) {
  const railRef = useRef(null);
  function scroll(direction) {
    if (!railRef.current) return;
    railRef.current.scrollBy({ left: direction * railRef.current.clientWidth * 0.78, behavior: "smooth" });
  }
  return (
    <section className={`carousel-section ${className}`} aria-label={label}>
      <div className="carousel-track" ref={railRef} aria-label={title}>{children}</div>
      <div className="carousel-controls">
        <button onClick={() => scroll(-1)} aria-label={`Scroll ${title} backward`}>‹</button>
        <button onClick={() => scroll(1)} aria-label={`Scroll ${title} forward`}>›</button>
      </div>
    </section>
  );
}

function ProductCarousel({ eyebrow, title, products, addToCart, wishlist, toggleWishlist, variant = "" }) {
  return (
    <section className={`catalog-section carousel-products ${variant}`}>
      <div className="section-heading"><div><span>{eyebrow}</span><h2>{title}</h2></div></div>
      <CarouselRail title={title} label={title}>
        {products.map((product) => <div className="carousel-product" key={product.id}><ProductCard product={product} addToCart={addToCart} saved={wishlist.includes(product.id)} toggleWishlist={toggleWishlist} /></div>)}
      </CarouselRail>
    </section>
  );
}

function CatalogPage({ products, categories, addToCart, wishlist, toggleWishlist, loading }) {
  const { name } = useParams();
  const categoryName = decodeURIComponent(name);
  const filtered = products.filter((product) => product.category === categoryName);
  return (
    <main className="page">
      <div className="category-pills">{categories.map((category) => <Link className={category.name === categoryName ? "active" : ""} key={category.id} to={`/category/${encodeURIComponent(category.name)}`}>{category.name}</Link>)}</div>
      <div className="section-heading"><div><span>{categoryName}</span><h2>Shop collection</h2></div></div>
      {loading ? <div className="loading-grid">{[1,2,3,4].map((n) => <div className="skeleton" key={n}></div>)}</div> :
        <ProductListing products={filtered} categories={categories} addToCart={addToCart} wishlist={wishlist} toggleWishlist={toggleWishlist} emptyTitle="No products in this category" />}
    </main>
  );
}

function ProductCollectionPage({ eyebrow, title, products, searchableProducts, searchTerm = "", categories = [], addToCart, wishlist, toggleWishlist, loading }) {
  const [liveSearch, setLiveSearch] = useState(searchTerm);
  useEffect(() => setLiveSearch(searchTerm), [searchTerm]);
  const listingProducts = searchableProducts ? searchProducts(searchableProducts, liveSearch) : products;
  return (
    <main className="page">
      <div className="section-heading"><div><span>{eyebrow}</span><h1>{title}</h1></div></div>
      {loading ? <div className="loading-grid">{[1,2,3,4].map((n) => <div className="skeleton" key={n}></div>)}</div> :
        <ProductListing products={listingProducts} categories={categories} searchValue={searchableProducts ? liveSearch : undefined} onSearchChange={searchableProducts ? setLiveSearch : undefined} allowCategoryFilter={Boolean(categories.length)} addToCart={addToCart} wishlist={wishlist} toggleWishlist={toggleWishlist} emptyTitle={searchableProducts ? "No matching products" : "No products available"} emptyDescription="Try changing your search or filters, or browse another collection." />}
    </main>
  );
}

function ProductListing({ products, categories = [], searchValue, onSearchChange, allowCategoryFilter = false, addToCart, wishlist, toggleWishlist, emptyTitle, emptyDescription }) {
  const [minimumPrice, setMinimumPrice] = useState("");
  const [maximumPrice, setMaximumPrice] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [availability, setAvailability] = useState("all");
  const [specificationKey, setSpecificationKey] = useState("");
  const [specificationValue, setSpecificationValue] = useState("");
  const [sortOrder, setSortOrder] = useState("relevance");
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const specificationOptions = products.flatMap((product) =>
    product.specifications && typeof product.specifications === "object" && !Array.isArray(product.specifications)
      ? Object.entries(product.specifications).map(([key, value]) => ({ key, value: String(value) }))
      : [],
  );
  const specificationKeys = [...new Set(specificationOptions.map((option) => option.key))].sort();
  const specificationValues = [...new Set(specificationOptions.filter((option) => option.key === specificationKey).map((option) => option.value))].sort();

  const filteredProducts = products.filter((product) => {
    const price = Number(product.price);
    if (minimumPrice !== "" && price < Number(minimumPrice)) return false;
    if (maximumPrice !== "" && price > Number(maximumPrice)) return false;
    if (allowCategoryFilter && categoryFilter && product.category !== categoryFilter) return false;
    if (availability === "in_stock" && Number(product.stock) <= 0) return false;
    if (availability === "out_of_stock" && Number(product.stock) > 0) return false;
    if (specificationKey && specificationValue &&
        String(product.specifications?.[specificationKey] ?? "") !== specificationValue) return false;
    return true;
  });
  const sortedProducts = [...filteredProducts];
  if (sortOrder === "price_ascending") sortedProducts.sort((left, right) => Number(left.price) - Number(right.price));
  if (sortOrder === "price_descending") sortedProducts.sort((left, right) => Number(right.price) - Number(left.price));
  if (sortOrder === "newest") sortedProducts.sort((left, right) => new Date(right.created_at || 0) - new Date(left.created_at || 0));
  const pageCount = Math.ceil(sortedProducts.length / pageSize);
  const currentPage = Math.min(page, Math.max(1, pageCount));
  const pageProducts = sortedProducts.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  useEffect(() => {
    setPage(1);
  }, [searchValue, minimumPrice, maximumPrice, categoryFilter, availability, specificationKey, specificationValue, sortOrder]);

  function changeSpecificationKey(value) {
    setSpecificationKey(value);
    setSpecificationValue("");
  }

  return (
    <>
      <div className="catalog-toolbar" aria-label="Filter and sort products">
        {onSearchChange && <label className="catalog-filter catalog-search-filter"><span>Search products</span><input type="search" value={searchValue} onChange={(event) => onSearchChange(event.target.value)} placeholder="Search by name, brand, or detail…" /></label>}
        {allowCategoryFilter && <label className="catalog-filter"><span>Category</span><select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}><option value="">All categories</option>{categories.map((category) => <option key={category.id} value={category.name}>{category.name}</option>)}</select></label>}
        <label className="catalog-filter catalog-price-filter"><span>Min price (₹)</span><input inputMode="decimal" type="number" min="0" value={minimumPrice} onChange={(event) => setMinimumPrice(event.target.value)} placeholder="No minimum" /></label>
        <label className="catalog-filter catalog-price-filter"><span>Max price (₹)</span><input inputMode="decimal" type="number" min="0" value={maximumPrice} onChange={(event) => setMaximumPrice(event.target.value)} placeholder="No maximum" /></label>
        <label className="catalog-filter"><span>Availability</span><select value={availability} onChange={(event) => setAvailability(event.target.value)}><option value="all">All products</option><option value="in_stock">In stock</option><option value="out_of_stock">Out of stock</option></select></label>
        {specificationKeys.length > 0 && <>
          <label className="catalog-filter"><span>Specification</span><select value={specificationKey} onChange={(event) => changeSpecificationKey(event.target.value)}><option value="">Any specification</option>{specificationKeys.map((key) => <option key={key} value={key}>{key}</option>)}</select></label>
          {specificationKey && <label className="catalog-filter"><span>{specificationKey}</span><select value={specificationValue} onChange={(event) => setSpecificationValue(event.target.value)}><option value="">Any value</option>{specificationValues.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>}
        </>}
        <label className="catalog-filter catalog-sort-filter"><span>Sort by</span><select value={sortOrder} onChange={(event) => setSortOrder(event.target.value)}><option value="relevance">Relevance</option><option value="newest">Newest</option><option value="price_ascending">Price: low to high</option><option value="price_descending">Price: high to low</option></select></label>
      </div>
      <div className="catalog-results-summary"><span>{sortedProducts.length} {sortedProducts.length === 1 ? "product" : "products"} found</span>{(minimumPrice || maximumPrice || categoryFilter || availability !== "all" || specificationValue) && <button type="button" onClick={() => { setMinimumPrice(""); setMaximumPrice(""); setCategoryFilter(""); setAvailability("all"); setSpecificationKey(""); setSpecificationValue(""); }}>Clear filters</button>}</div>
      {pageProducts.length ? <div className="product-grid">{pageProducts.map((product) => <ProductCard key={product.id} product={product} addToCart={addToCart} saved={wishlist.includes(product.id)} toggleWishlist={toggleWishlist} />)}</div> :
        <div className="empty-state"><h2>{emptyTitle}</h2><p>{emptyDescription}</p></div>}
      {pageCount > 1 && <nav className="catalog-pagination" aria-label="Product pages">
        <button type="button" onClick={() => setPage(currentPage - 1)} disabled={currentPage === 1}>Previous</button>
        <span>Page {currentPage} of {pageCount}</span>
        <button type="button" onClick={() => setPage(currentPage + 1)} disabled={currentPage === pageCount}>Next</button>
      </nav>}
    </>
  );
}

function BrandPage({ products, addToCart, wishlist, toggleWishlist, loading }) {
  const { name } = useParams();
  const brand = decodeURIComponent(name);
  const brandedProducts = products.filter((product) => product.name?.toLowerCase().includes(brand.toLowerCase()));
  return <ProductCollectionPage eyebrow="SHOP BY BRAND" title={brand} products={brandedProducts} addToCart={addToCart} wishlist={wishlist} toggleWishlist={toggleWishlist} loading={loading} />;
}

function CategoryDirectoryPage({ categories }) {
  const categoryArtwork = {
    Mobiles: "/images/phone.jpg",
    Appliances: "/images/appliances.jpg",
    Laptops: "/images/laptop.jpg",
    "Home & Furniture": "/images/home.jpg",
    "Clothes & Fashion": "/images/fashion.jpg",
    Electronics: "/images/electronics.jpg",
    Books: "/images/books.jpg",
  };
  return (
    <main className="page">
      <div className="section-heading"><div><span>EXPLORE THE STORE</span><h1>All categories</h1></div></div>
      <div className="category-directory">{categories.map((category) => <Link to={`/category/${encodeURIComponent(category.name)}`} key={category.id}><img src={categoryArtwork[category.name] || "/images/product.png"} alt="" /><span>{category.name}</span><b>Browse →</b></Link>)}</div>
    </main>
  );
}

function ProductCard({ product, addToCart, saved, toggleWishlist }) {
  const discount = Number(product.discount || 0);
  const original = discount ? Math.round(Number(product.price) * 100 / (100 - discount)) : null;
  return (
    <article className="product-card">
      <div className="product-media">
        {discount > 0 && <span className="discount">-{discount}%</span>}
        <button className={`heart ${saved ? "saved" : ""}`} onClick={() => toggleWishlist(product.id)} aria-label="Toggle wishlist">♥</button>
        <Link className="product-open product-image-open" to={`/product/${product.id}`} aria-label={`View ${product.name}`}>
          <Image product={product} />
        </Link>
      </div>
      <div className="product-info">
        <span className="product-category">{product.category}</span>
        <h3><Link className="product-open product-title-open" to={`/product/${product.id}`}>{product.name}</Link></h3>
        <div className="price-row"><strong>{currency(product.price)}</strong>{original && <del>{currency(original)}</del>}</div>
        <button className="add-button" onClick={() => addToCart(product)} disabled={Number(product.stock) === 0}>{Number(product.stock) === 0 ? "Out of stock" : "Add to cart"}</button>
      </div>
    </article>
  );
}

function Image({ product, imageOverride }) {
  const [failed, setFailed] = useState(false);
  const artwork = {
    "phone1.jpeg": "/images/phone.jpg",
    "fridge1.jpeg": "/images/appliances.jpg",
    "tv1.jpeg": "/images/tv.jpg",
    "Samsung_Galaxy.jpg": "/images/phone.jpg",
    "asus_tuf.jpeg": "/images/laptop.jpg",
    "men_jacket.jpeg": "/images/jacket.jpg",
    "boat-airdopes.jpeg": "/images/earbuds.jpg",
    "mattress.jpeg": "/images/mattress.jpg",
  };
  const imagePath = imageOverride || product.image || "product.png";
  const imageUrl = artwork[imagePath] ||
    (/^https?:\/\//i.test(imagePath) ? imagePath : `/images/${imagePath}`);
  useEffect(() => setFailed(false), [imageUrl]);
  if (failed) return <div className="image-fallback">FindmyGears</div>;
  return <img src={imageUrl} alt={product.name} onError={() => setFailed(true)} />;
}

function ProductPage({ products, addToCart, wishlist, toggleWishlist, session, loading }) {
  const { id } = useParams();
  const product = products.find((item) => String(item.id) === id);
  const [selectedImage, setSelectedImage] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);
  useEffect(() => setSelectedImage(0), [id]);
  useEffect(() => {
    if (!zoomOpen) return undefined;
    function closeOnEscape(event) {
      if (event.key === "Escape") setZoomOpen(false);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [zoomOpen]);
  if (loading) return <main className="page"><div className="loading-line">Loading product…</div></main>;
  if (!product) return <main className="page"><div className="empty-state"><h1>Product not found</h1><Link className="primary-button" to="/">Back to store</Link></div></main>;
  const galleryImages = [product.image, ...(Array.isArray(product.images) ? product.images : [])]
    .filter((image, index, list) => image && list.indexOf(image) === index);
  if (!galleryImages.length) galleryImages.push("product.png");
  const relatedProducts = products.filter((item) => item.id !== product.id && item.category === product.category).slice(0, 7);
  const discount = Number(product.discount || 0);
  const customSpecifications = product.specifications && typeof product.specifications === "object" && !Array.isArray(product.specifications)
    ? Object.entries(product.specifications).filter(([name, value]) => name && value !== null && value !== undefined && String(value).trim())
    : [];
  const specifications = [
    ["Product", product.name],
    ["Category", product.category || "—"],
    ["Price", currency(product.price)],
    ["Offer", discount > 0 ? `${discount}% discount` : "No listed discount"],
    ["Availability", Number(product.stock) > 0 ? "In stock" : "Out of stock"],
    ["Stock available", String(product.stock ?? 0)],
    ...customSpecifications,
  ];
  return (
    <main className="product-page page">
      <div className="product-breadcrumbs"><Link to="/">Home</Link><span>›</span>{product.category && <><Link to={`/category/${encodeURIComponent(product.category)}`}>{product.category}</Link><span>›</span></>}<span>{product.name}</span></div>
      <div className="product-detail-layout">
        <section className="product-gallery-column" aria-label="Product images">
          <div className="product-gallery"><Image product={product} imageOverride={galleryImages[selectedImage]} /><button className="product-gallery-zoom" type="button" onClick={() => setZoomOpen(true)} aria-label="Zoom product image">⌕</button>{galleryImages.length > 1 && <><button className="gallery-arrow previous" onClick={() => setSelectedImage((selectedImage + galleryImages.length - 1) % galleryImages.length)} aria-label="Previous product image">‹</button><button className="gallery-arrow next" onClick={() => setSelectedImage((selectedImage + 1) % galleryImages.length)} aria-label="Next product image">›</button></>}</div>
          <div className="product-thumbnails" aria-label="Choose product image">{galleryImages.map((image, index) => <button className={selectedImage === index ? "active" : ""} key={`${image}-${index}`} onClick={() => setSelectedImage(index)} aria-label={`Show product image ${index + 1}`} aria-current={selectedImage === index ? "true" : undefined}><Image product={product} imageOverride={image} /></button>)}</div>
        </section>
        <section className="product-details">
          <span className="eyebrow">{product.category || "FindmyGears collection"}</span>
          <h1>{product.name}</h1>
          <p className="product-description">{product.description || "Explore the product details and current availability below."}</p>
          <div className="product-price-panel"><div><span>Our price</span><strong>{currency(product.price)}</strong></div>{discount > 0 && <span className="product-offer-badge">{discount}% off</span>}</div>
          <div className={`product-stock-panel ${Number(product.stock) === 0 ? "unavailable" : Number(product.stock) <= 5 ? "low-stock" : "available"}`}><strong>{Number(product.stock) === 0 ? "Out of stock" : Number(product.stock) <= 5 ? "Low stock" : "In stock"}</strong><span>{Number(product.stock) > 0 ? `${product.stock} available` : "Check back later for availability."}</span></div>
          <div className="product-buy-actions">
            <button className="primary-button" onClick={() => addToCart(product)} disabled={Number(product.stock) === 0}>Add to cart</button>
            <button className="buy-now-button" onClick={() => addToCart(product, true)} disabled={Number(product.stock) === 0}>Buy now</button>
            <button className={`detail-heart ${wishlist.includes(product.id) ? "saved" : ""}`} onClick={() => toggleWishlist(product.id)} aria-label={wishlist.includes(product.id) ? "Remove from wishlist" : "Add to wishlist"}>♥</button>
          </div>
          <div className="product-service-notes"><p><strong>Secure checkout</strong><span>Pay using the available checkout options.</span></p><p><strong>Delivery information</strong><span>Delivery options and charges are shown at checkout.</span></p></div>
        </section>
      </div>
      <section className="product-information">
        <div className="product-information-heading"><span className="eyebrow">PRODUCT INFORMATION</span><h2>Details & specifications</h2></div>
        {product.description && <p className="product-long-description">{product.description}</p>}
        <div className="specification-table">{specifications.map(([label, value]) => <div key={label}><strong>{label}</strong><span>{value}</span></div>)}</div>
      </section>
      <ProductReviews product={product} session={session} />
      {relatedProducts.length > 0 && <ProductCarousel eyebrow="MORE TO EXPLORE" title={`More in ${product.category}`} products={relatedProducts} addToCart={addToCart} wishlist={wishlist} toggleWishlist={toggleWishlist} />}
      {zoomOpen && <div className="product-zoom-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setZoomOpen(false); }}><section className="product-zoom-dialog" role="dialog" aria-modal="true" aria-label={`${product.name} image preview`}><button type="button" onClick={() => setZoomOpen(false)} aria-label="Close image preview">×</button><Image product={product} imageOverride={galleryImages[selectedImage]} /></section></div>}
    </main>
  );
}

function ProductReviews({ product, session }) {
  const [reviews, setReviews] = useState([]);
  const [rating, setRating] = useState(0);
  const [reviewText, setReviewText] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const userId = session?.user?.id;

  useEffect(() => {
    let active = true;
    async function loadReviews() {
      setLoading(true);
      setLoadError("");
      if (!supabase) {
        setLoadError("Reviews are unavailable because Supabase is not configured.");
        setLoading(false);
        return;
      }
      try {
        const { data, error } = await supabase
          .from("product_reviews")
          .select("id, user_id, rating, review, created_at")
          .eq("product_id", product.id)
          .order("created_at", { ascending: false });
        if (error) throw error;
        if (!active) return;
        const loadedReviews = data || [];
        setReviews(loadedReviews);
        const ownReview = loadedReviews.find((item) => item.user_id === userId);
        setRating(ownReview?.rating || 0);
        setReviewText(ownReview?.review || "");
      } catch (error) {
        if (active) setLoadError(error.message);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadReviews();
    return () => { active = false; };
  }, [product.id, userId]);

  async function submitReview(event) {
    event.preventDefault();
    setFormError("");
    setNotice("");
    if (!rating) {
      setFormError("Choose a star rating before submitting.");
      return;
    }
    if (reviewText.trim().length < 5) {
      setFormError("Write at least 5 non-space characters in your review.");
      return;
    }
    if (!supabase) {
      setFormError("Reviews are unavailable because Supabase is not configured.");
      return;
    }
    setSaving(true);
    try {
      const { data, error } = await supabase
        .from("product_reviews")
        .upsert({
          product_id: product.id,
          user_id: userId,
          rating,
          review: reviewText.trim(),
        }, { onConflict: "product_id,user_id" })
        .select("id, user_id, rating, review, created_at")
        .single();
      if (error) throw error;
      setReviews((current) => [
        data,
        ...current.filter((item) => item.user_id !== userId),
      ].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)));
      setNotice("Your review has been saved.");
    } catch (error) {
      setFormError(error.message);
    } finally {
      setSaving(false);
    }
  }

  const averageRating = reviews.length
    ? reviews.reduce((sum, item) => sum + Number(item.rating), 0) / reviews.length
    : 0;
  const ownReview = reviews.some((item) => item.user_id === userId);

  return (
    <section className="product-reviews">
      <div className="product-reviews-heading">
        <div><span className="eyebrow">CUSTOMER FEEDBACK</span><h2>Ratings & reviews</h2></div>
        <div className="review-rating-summary">
          <strong>{reviews.length ? averageRating.toFixed(1) : "—"}</strong>
          <span className="review-stars" aria-label={reviews.length ? `${averageRating.toFixed(1)} out of 5 stars` : "No ratings yet"}>
            {"★".repeat(Math.round(averageRating))}{"☆".repeat(5 - Math.round(averageRating))}
          </span>
          <small>{reviews.length} {reviews.length === 1 ? "review" : "reviews"}</small>
        </div>
      </div>
      {session ? (
        <form className="product-review-form" onSubmit={submitReview}>
          <h3>{ownReview ? "Update your review" : "Rate this product"}</h3>
          <div className="review-rating-picker" role="group" aria-label="Your rating">
            {[1, 2, 3, 4, 5].map((value) => (
              <button key={value} type="button" aria-label={`${value} star${value === 1 ? "" : "s"}`} aria-pressed={rating === value} onClick={() => setRating(value)}>
                {value <= rating ? "★" : "☆"}
              </button>
            ))}
          </div>
          <label htmlFor={`review-${product.id}`}>Your review</label>
          <textarea id={`review-${product.id}`} value={reviewText} onChange={(event) => setReviewText(event.target.value)} minLength="5" maxLength="1500" required placeholder="What did you think about this product?" />
          {formError && <p className="form-error" role="alert">{formError}</p>}
          {notice && <p className="form-success" role="status">{notice}</p>}
          <button className="primary-button" type="submit" disabled={saving || loading}>{saving ? "Saving…" : ownReview ? "Update review" : "Submit review"}</button>
        </form>
      ) : (
        <div className="review-signin-prompt"><p>Sign in to rate this product and write a review.</p><Link className="primary-button" to="/login" state={{ from: window.location.pathname }} onClick={() => sessionStorage.setItem("eazydeals_auth_return_to", window.location.pathname)}>Sign in to review</Link></div>
      )}
      {loadError && <p className="form-error review-load-error" role="alert">{loadError}</p>}
      {loading ? <p className="review-status">Loading reviews…</p> : reviews.length ? (
        <div className="product-review-list">
          {reviews.map((item) => (
            <article className="product-review-card" key={item.id}>
              <div className="product-review-card-heading">
                <span>Customer</span>
                <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</time>
              </div>
              <div className="review-stars" aria-label={`${item.rating} out of 5 stars`}>{"★".repeat(Number(item.rating))}{"☆".repeat(5 - Number(item.rating))}</div>
              <p>{item.review}</p>
            </article>
          ))}
        </div>
      ) : !loadError && <p className="review-status">No reviews yet. Be the first to share your experience.</p>}
    </section>
  );
}

function SignInPrompt({ product, onClose, onSignIn }) {
  useEffect(() => {
    function closeOnEscape(event) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, []);

  return (
    <div className="signin-prompt-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="signin-prompt" role="dialog" aria-modal="true" aria-labelledby="signin-prompt-title">
        <button className="signin-prompt-close" onClick={onClose} aria-label="Close sign-in prompt">×</button>
        <span className="signin-prompt-icon">↗</span>
        <span className="eyebrow">ONE QUICK STEP</span>
        <h2 id="signin-prompt-title">Sign in to continue</h2>
        <p>Sign in or create an account to add <strong>{product.name}</strong> to your cart. We’ll keep your selection for you.</p>
        <div className="signin-prompt-product"><Image product={product} /><span>{product.name}</span><strong>{currency(product.price)}</strong></div>
        <button className="primary-button" onClick={onSignIn}>Sign in or create account</button>
        <button className="signin-prompt-cancel" onClick={onClose}>Continue browsing</button>
      </section>
    </div>
  );
}

function AuthPage({ session, purchasePending, returnTo, adminMode = false, storeSettings }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState("login");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaNonce, setCaptchaNonce] = useState(0);
  const navigate = useNavigate();
  const safeReturnTo = adminMode ? "/admin" : returnTo?.startsWith("/") && !returnTo.startsWith("//") ? returnTo : "/account";

  if (!supabase) return <main className="page"><div className="empty-state"><h1>Supabase is not configured</h1></div></main>;
  if (session) return <Navigate to={adminMode ? "/admin" : purchasePending ? "/cart" : safeReturnTo} replace />;

  function changeMode(nextMode) {
    setMode(nextMode);
    setCaptchaToken("");
    setCaptchaNonce((current) => current + 1);
    setError("");
    setMessage("");
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);
    try {
      if (!turnstileSiteKey) throw new Error("Email sign-in is unavailable until Cloudflare Turnstile is configured.");
      if (!captchaToken) throw new Error("Complete the security check before continuing.");
      if (mode === "reset") {
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, { captchaToken });
        if (resetError) throw resetError;
        setMessage("Password reset instructions have been sent.");
      } else if (mode === "register") {
        const { error: authError } = await supabase.auth.signUp({ email, password, options: { captchaToken } });
        if (authError) throw authError;
        setMessage("Check your email to confirm the account.");
      } else {
        const { data, error: authError } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken } });
        if (authError) throw authError;
        if (adminMode) {
          const { data: profileData, error: profileError } = await supabase.from("profiles").select("is_admin").eq("id", data.user.id).maybeSingle();
          if (profileError || !profileData?.is_admin) {
            const { error: signOutError } = await supabase.auth.signOut();
            if (signOutError) throw new Error(`This account is not an administrator, and sign-out failed: ${signOutError.message}`);
            if (profileError) throw new Error(`Could not verify admin access: ${profileError.message}`);
            throw new Error("This account does not have admin access.");
          }
          navigate("/admin", { replace: true });
          return;
        }
        if (!purchasePending) {
          sessionStorage.removeItem("eazydeals_auth_return_to");
          navigate(safeReturnTo);
        }
      }
    } catch (authError) {
      setError(authError.message || "Authentication failed. Please try again.");
    } finally {
      setBusy(false);
      setCaptchaToken("");
      setCaptchaNonce((current) => current + 1);
    }
  }

  async function signInWithGoogle() {
    setError("");
    if (adminMode) return;
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/account` },
    });
    if (oauthError) setError(oauthError.message);
  }

  return (
    <main className="auth-page">
      <section className="auth-art"><div><img className="auth-brand-logo" src={storeSettings.logo_url || defaultStoreSettings.logo_url} alt={storeSettings.store_name || defaultStoreSettings.store_name} /><h1>{adminMode ? "Secure store administration." : "Shop beautifully. Live simply."}</h1></div></section>
      <section className="auth-form">
        <div>
          <span className="eyebrow">{adminMode ? "ADMIN ACCESS" : mode === "reset" ? "Account recovery" : "Welcome"}</span>
          <h1>{adminMode ? "Admin sign in" : mode === "reset" ? "Reset password" : mode === "register" ? "Create your account" : "Sign in"}</h1>
          <form onSubmit={submit}>
            <label>Email address<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required placeholder="you@example.com" /></label>
            {mode !== "reset" && <label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength="6" placeholder="Minimum 6 characters" /></label>}
            {turnstileSiteKey ? <Turnstile key={captchaNonce} siteKey={turnstileSiteKey} onSuccess={setCaptchaToken} onExpire={() => setCaptchaToken("")} onError={() => { setCaptchaToken(""); setError("Cloudflare Turnstile could not load. Refresh the page and try again."); }} /> : <p className="form-error" role="alert">Security verification is not configured. Email authentication is unavailable.</p>}
            {error && <p className="form-error">{error}</p>}
            {message && <p className="form-success">{message}</p>}
            <button className="primary-button" type="submit" disabled={busy || !turnstileSiteKey || !captchaToken}>{busy ? "Please wait…" : mode === "reset" ? "Send reset link" : mode === "register" ? "Create account" : adminMode ? "Sign in to admin" : "Sign in"}</button>
          </form>
          {!adminMode && mode === "login" && <><div className="auth-divider"><span>or continue with</span></div><button className="google-button" type="button" onClick={signInWithGoogle}><strong>G</strong> Continue with Google</button></>}
          <div className="auth-links">
            {mode !== "login" && !adminMode && <button onClick={() => changeMode("login")}>Back to sign in</button>}
            {!adminMode && mode === "login" && <><button onClick={() => changeMode("register")}>Create account</button><button onClick={() => changeMode("reset")}>Forgot password?</button></>}
            {adminMode && <Link to="/admin">Back to admin panel</Link>}
          </div>
        </div>
      </section>
    </main>
  );
}

function CartPage({ cart, updateQuantity }) {
  const total = cart.reduce((sum, item) => sum + Number(item.price) * item.quantity, 0);
  return (
    <main className="page cart-page">
      <div className="section-heading"><div><span>Your bag</span><h1>Shopping cart</h1></div></div>
      {!cart.length ? <div className="empty-state"><h2>Your cart is empty</h2><Link className="primary-button" to="/">Continue shopping</Link></div> :
        <div className="cart-layout">
          <div className="cart-items">
            {cart.map((item) => (
              <article className="cart-item" key={item.id}>
                <Link className="cart-product-image" to={`/product/${item.id}`} aria-label={`View ${item.name}`}><Image product={item} /></Link>
                <div><span>{item.category}</span><h2><Link className="product-open product-title-open" to={`/product/${item.id}`}>{item.name}</Link></h2><strong>{currency(item.price)}</strong></div>
                <div className="quantity"><button onClick={() => updateQuantity(item.id, item.quantity - 1)} aria-label="Decrease">−</button><span>{item.quantity}</span><button onClick={() => updateQuantity(item.id, item.quantity + 1)} aria-label="Increase">+</button></div>
                <button className="remove" onClick={() => updateQuantity(item.id, 0)}>Remove</button>
              </article>
            ))}
          </div>
          <aside className="order-summary"><span>Items subtotal</span><h2>{currency(total)}</h2><p>Shipping and any configured tax are calculated at checkout.</p><Link className="primary-button" to="/checkout">Proceed to checkout</Link></aside>
        </div>}
    </main>
  );
}

function WishlistPage({ products, addToCart, toggleWishlist }) {
  return (
    <main className="page">
      <div className="section-heading"><div><span>Saved for later</span><h1>My wishlist</h1></div></div>
      {!products.length ? <div className="empty-state"><h2>Your wishlist is empty</h2><Link className="primary-button" to="/">Discover products</Link></div> :
        <div className="product-grid">{products.map((product) => <ProductCard key={product.id} product={product} addToCart={addToCart} saved toggleWishlist={toggleWishlist} />)}</div>}
    </main>
  );
}

function CheckoutPage({ cart, session, profile, storeSettings, storeSettingsLoading, storeSettingsError, whatsappAlertsEnabled, clearCart }) {
  const [address, setAddress] = useState(profile?.address || "");
  const [city, setCity] = useState(profile?.city || "");
  const [pincode, setPincode] = useState(profile?.pincode || "");
  const [stateName, setStateName] = useState(profile?.state || "");
  const [reference, setReference] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const [notificationWarning, setNotificationWarning] = useState("");
  const [busy, setBusy] = useState(false);
  const subtotal = cart.reduce((sum, item) => sum + Number(item.price) * item.quantity, 0);
  const freeShippingThreshold = storeSettings.free_shipping_threshold == null ? null : Number(storeSettings.free_shipping_threshold);
  const shippingFee = freeShippingThreshold !== null && subtotal >= freeShippingThreshold ? 0 : Number(storeSettings.shipping_fee || 0);
  const taxAmount = Number((subtotal * Number(storeSettings.tax_rate || 0) / 100).toFixed(2));
  const total = Number((subtotal + shippingFee + taxAmount).toFixed(2));
  const upiId = storeSettings.upi_id || import.meta.env.VITE_UPI_ID || "";
  const storeName = storeSettings.upi_payee_name || storeSettings.store_name || import.meta.env.VITE_STORE_NAME || "FindmyGears";
  const upiLink = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(storeName)}&am=${total}&cu=INR`;

  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const { data: order, error: orderError } = await supabase.rpc("submit_order", {
        p_payment_reference: reference.trim(),
        p_address: `${address.trim()}, ${city.trim()}, ${stateName.trim()} ${pincode.trim()}`,
        p_items: cart.map((item) => ({ product_id: item.id, quantity: item.quantity })),
      });
      if (orderError) throw orderError;
      if (!order?.id) throw new Error("The order could not be confirmed by the server.");
      if (whatsappAlertsEnabled) {
        try {
          await sendOrderWhatsAppAlert(order.id, session.access_token);
        } catch (notificationError) {
          setNotificationWarning(notificationError.message);
        }
      }
      await supabase.from("carts").delete().eq("user_id", session.user.id);
      clearCart();
      setSubmitted(true);
    } catch (checkoutError) {
      setError(checkoutError.message);
    } finally {
      setBusy(false);
    }
  }

  if (submitted) return <main className="page"><div className="success-state"><span>✓</span><h1>Order submitted</h1><p>Our team will verify the UPI reference before confirming your order.</p>{notificationWarning && <p className="checkout-notification-warning" role="status">{notificationWarning} Your order is still saved successfully.</p>}<Link className="primary-button" to="/orders">View orders</Link></div></main>;
  if (storeSettingsLoading) return <main className="page"><div className="loading-line">Loading secure checkout settings…</div></main>;
  if (storeSettingsError) return <main className="page"><div className="empty-state"><h1>Checkout is temporarily unavailable</h1><p>{storeSettingsError}</p><Link className="secondary-button" to="/cart">Return to cart</Link></div></main>;
  if (!cart.length) return <main className="page"><div className="empty-state"><h1>No items to checkout</h1><Link className="primary-button" to="/">Continue shopping</Link></div></main>;

  return (
    <main className="page checkout-page">
      <div className="section-heading"><div><span>Secure checkout</span><h1>Complete your order</h1></div></div>
      <div className="checkout-layout">
        <form onSubmit={submit}>
          <fieldset><legend>Delivery details</legend><label>Address<textarea value={address} onChange={(event) => setAddress(event.target.value)} required /></label><div className="field-row"><label>City<input value={city} onChange={(event) => setCity(event.target.value)} required /></label><label>State<input value={stateName} onChange={(event) => setStateName(event.target.value)} required /></label><label>PIN code<input value={pincode} onChange={(event) => setPincode(event.target.value)} required /></label></div></fieldset>
          <fieldset><legend>UPI payment</legend><div className="upi-box"><span>Pay to</span><strong>{upiId || "UPI ID not configured"}</strong><b>{currency(total)}</b><a className="primary-button" href={upiLink}>Open UPI app</a></div><label>UPI transaction / UTR reference<input value={reference} onChange={(event) => setReference(event.target.value)} required minLength="4" maxLength="120" placeholder="Example: 123456789012" /></label></fieldset>
          {error && <p className="form-error">{error}</p>}
          <button className="primary-button" type="submit" disabled={busy}>{busy ? "Submitting…" : "Submit for verification"}</button>
        </form>
        <aside className="order-summary"><span>Order total</span>{cart.map((item) => <div className="summary-line" key={item.id}><span>{item.name} × {item.quantity}</span><strong>{currency(item.price * item.quantity)}</strong></div>)}<div className="summary-line"><span>Items subtotal</span><strong>{currency(subtotal)}</strong></div><div className="summary-line"><span>Shipping</span><strong>{shippingFee ? currency(shippingFee) : "Free"}</strong></div><div className="summary-line"><span>Tax</span><strong>{currency(taxAmount)}</strong></div><h2>{currency(total)}</h2><p>Final amounts are recalculated securely when you submit your order.</p></aside>
      </div>
    </main>
  );
}
