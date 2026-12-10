import { BrandMarquee, Footer, Header, SignInPrompt } from "./components/Storefront.jsx";
import { defaultStoreSettings, fetchAllPages, publicImageSource } from "./lib/storeUtils.js";
import { AccountPage } from "./pages/AccountPage.jsx";
import { AdminAccessPage } from "./admin/AdminAccessPage.jsx";
import { AdminPage } from "./admin/AdminPage.jsx";
import { AdminLoginPage } from "./admin/AdminLoginPage.jsx";
import { BrandPage } from "./pages/BrandPage.jsx";
import { CartPage } from "./pages/CartPage.jsx";
import { CatalogPage } from "./pages/CatalogPage.jsx";
import { CategoryDirectoryPage } from "./pages/CategoryDirectoryPage.jsx";
import { CheckoutPage } from "./pages/CheckoutPage.jsx";
import { DealsPage } from "./pages/DealsPage.jsx";
import { HomePage } from "./pages/HomePage.jsx";
import { LoginPage } from "./pages/LoginPage.jsx";
import { OrdersPage } from "./pages/OrdersPage.jsx";
import { PrivacyPolicyPage } from "./pages/PrivacyPolicyPage.jsx";
import { ProductPage } from "./pages/ProductPage.jsx";
import { SearchPage } from "./pages/SearchPage.jsx";
import { TermsAndConditionsPage } from "./pages/TermsAndConditionsPage.jsx";
import { WishlistPage } from "./pages/WishlistPage.jsx";
import { supabase } from "./supabase";
import React, { useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";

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
    const siteUrl = "https://findmygears.com";
    const pathname = location.pathname;
    const segments = pathname.split("/").filter(Boolean);
    const decodeSegment = (value) => {
      try {
        return decodeURIComponent(value || "");
      } catch {
        return value || "";
      }
    };
    const segment = decodeSegment(segments[1]);
    let title = "Shop Electronics, Mobiles & More | FindmyGears";
    let description = "Shop electronics, mobiles, laptops, home appliances, and everyday tech at FindmyGears. Explore products and current deals online.";
    let image = "/images/findmygears-logo.png";
    let indexable = true;

    if (pathname === "/deals") {
      title = "Deals on Electronics & More | FindmyGears";
      description = "Explore current offers on electronics, mobiles, laptops, home appliances, and more at FindmyGears.";
    } else if (pathname === "/categories") {
      title = "Shop by Category | FindmyGears";
      description = "Browse FindmyGears categories to discover electronics, mobile devices, laptops, home products, and more.";
    } else if (pathname === "/terms-and-conditions") {
      title = "Terms & Conditions | FindmyGears";
      description = "Read the terms and conditions for shopping at FindmyGears.";
    } else if (pathname === "/privacy-policy") {
      title = "Privacy Policy | FindmyGears";
      description = "Learn how FindmyGears handles information when you browse or shop on our website.";
    } else if (segments[0] === "product") {
      const product = products.find((item) => String(item.id) === segment);
      if (product) {
        title = `${product.name} | FindmyGears`;
        description = product.description || `Explore ${product.name}, pricing, availability, and details at FindmyGears.`;
        image = publicImageSource(product.image) || image;
      } else {
        title = "Product | FindmyGears";
        indexable = loading;
      }
    } else if (segments[0] === "category") {
      const category = categories.find((item) => item.name === segment && item.is_active);
      title = `${segment} Online | FindmyGears`;
      description = `Shop ${segment} products at FindmyGears. Browse the collection, check availability, and explore current offers.`;
      indexable = loading || Boolean(category);
    } else if (segments[0] === "brand") {
      title = `${segment} Products | FindmyGears`;
      description = `Explore ${segment} products at FindmyGears and browse the available collection.`;
      indexable = loading || products.some((product) => product.name?.toLowerCase().includes(segment.toLowerCase()));
    } else {
      indexable = false;
    }

    if (["admin", "account", "cart", "checkout", "login", "orders", "wishlist", "search"].includes(segments[0])) {
      indexable = false;
    }

    const canonicalUrl = `${siteUrl}${pathname}`;
    const absoluteImageUrl = new URL(image, siteUrl).href;
    const metaDescription = description.replace(/\s+/g, " ").trim().slice(0, 160);
    document.title = title;
    document.querySelector('meta[name="description"]')?.setAttribute("content", metaDescription);
    document.querySelector('meta[name="robots"]')?.setAttribute(
      "content",
      indexable ? "index,follow,max-image-preview:large" : "noindex,nofollow",
    );
    document.querySelector('meta[property="og:title"]')?.setAttribute("content", title);
    document.querySelector('meta[property="og:description"]')?.setAttribute("content", metaDescription);
    document.querySelector('meta[property="og:url"]')?.setAttribute("content", canonicalUrl);
    document.querySelector('meta[property="og:image"]')?.setAttribute("content", absoluteImageUrl);
    document.querySelector('meta[name="twitter:title"]')?.setAttribute("content", title);
    document.querySelector('meta[name="twitter:description"]')?.setAttribute("content", metaDescription);
    document.querySelector('meta[name="twitter:image"]')?.setAttribute("content", absoluteImageUrl);

    const canonicalLink = document.querySelector('link[rel="canonical"]');
    if (canonicalLink) {
      if (indexable) canonicalLink.setAttribute("href", canonicalUrl);
      else canonicalLink.removeAttribute("href");
    }
  }, [location.pathname, products, categories, loading]);

  useEffect(() => {
    setQuery(location.pathname === "/search" ? searchTerm : "");
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(""), 3000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function refreshCatalog() {
    try {
      const [categoryResult, productResult] = await Promise.all([
        supabase.from("categories").select("*").eq("is_active", true).order("name"),
        fetchAllPages((from, to) => supabase.from("products").select("*").eq("is_active", true).order("name").order("id").range(from, to)),
      ]);
      const failedResult = [categoryResult, productResult].find((result) => result.error);
      if (failedResult) {
        setNotice(`Could not load catalog: ${failedResult.error.message}`);
        return false;
      }
      const activeProducts = productResult.data || [];
      const activeProductIds = new Set(activeProducts.map((product) => product.id));
      setCategories(categoryResult.data || []);
      setProducts(activeProducts);
      setCart((current) => current.filter((product) => activeProductIds.has(product.id)));
      return true;
    } catch (error) {
      setNotice(`Could not load catalog: ${error.message || "request failed"}`);
      return false;
    }
  }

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
    setCart((cartResult.data || []).filter((row) => row.products).map((row) => ({
      ...row.products,
      quantity: row.quantity,
    })));
    setWishlist((wishlistResult.data || []).map((row) => row.product_id));
  }

  function refreshPrivateState(user) {
    void loadPrivateState(user)
      .catch((error) => {
        setNotice(`Could not load account data: ${error.message || "request failed"}`);
      })
      .finally(() => setAuthLoading(false));
  }

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    refreshCatalog().finally(() => setLoading(false));
    supabase.auth.getSession().then(({ data, error }) => {
      if (error) throw error;
      setSession(data.session);
      refreshPrivateState(data.session?.user);
    }).catch((error) => {
      setNotice(`Could not restore sign-in: ${error.message || "request failed"}`);
      setAuthLoading(false);
    });

    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      window.setTimeout(() => refreshPrivateState(nextSession?.user), 0);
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
        .select("*")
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
          <HomePage products={products} categories={categories} brands={brands} banners={banners} addToCart={addToCart} wishlist={wishlist} toggleWishlist={toggleWishlist} loading={loading} />
        } />
        <Route path="/category/:name" element={
          <CatalogPage products={products} categories={categories} addToCart={addToCart} wishlist={wishlist} toggleWishlist={toggleWishlist} loading={loading} />
        } />
        <Route path="/product/:id" element={
          <ProductPage products={products} addToCart={addToCart} wishlist={wishlist} toggleWishlist={toggleWishlist} session={session} loading={loading} />
        } />
        <Route path="/search" element={<SearchPage products={products} searchTerm={searchTerm} categories={categories} {...{ addToCart, wishlist, toggleWishlist, loading }} />} />
        <Route path="/deals" element={<DealsPage products={products} categories={categories} {...{ addToCart, wishlist, toggleWishlist, loading }} />} />
        <Route path="/brand/:name" element={
          <BrandPage products={products} addToCart={addToCart} wishlist={wishlist} toggleWishlist={toggleWishlist} loading={loading} />
        } />
        <Route path="/categories" element={
          <CategoryDirectoryPage categories={categories} />
        } />
        <Route path="/terms-and-conditions" element={<TermsAndConditionsPage />} />
        <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
        <Route path="/login" element={<LoginPage session={session} purchasePending={Boolean(pendingPurchaseId)} returnTo={location.state?.from || sessionStorage.getItem("eazydeals_auth_return_to")} storeSettings={storeSettings} />} />
        <Route path="/admin/login" element={<AdminLoginPage session={session} storeSettings={storeSettings} />} />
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
            session && (profile?.role === "admin" || profile?.role === "staff" || profile?.is_admin) ? <AdminPage adminUserId={session.user.id} role={profile.role === "staff" ? "staff" : "admin"} storeSettings={storeSettings} onStoreSettingsChanged={(settings) => { setStoreSettings(settings); setStoreSettingsError(""); setStoreSettingsLoading(false); }} onNotificationSettingsChanged={setWhatsappAlertsEnabled} onCatalogVisibilityChanged={refreshCatalog} /> :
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

export default App;
