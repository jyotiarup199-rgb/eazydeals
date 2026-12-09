import { Image } from "../components/Storefront.jsx";
import { brandLogoSource, cleanProductModel, cleanProductName, currency, defaultNotificationSettings, defaultStoreSettings, fetchAllPages, isOrderPaymentVerified, orderStatusTransitions, sendOrderWhatsAppAlert } from "../lib/storeUtils.js";
import { supabase } from "../supabase";
import Papa from "papaparse";
import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

function getProductModel(product) {
  const specifications = product.specifications && typeof product.specifications === "object" && !Array.isArray(product.specifications)
    ? Object.entries(product.specifications)
    : [];
  const model = specifications.find(([name]) => name.trim().toLowerCase() === "model")?.[1];
  return model === null || model === undefined ? "" : cleanProductModel(model);
}

function getProductSpecificationCount(product) {
  const specifications = product.specifications && typeof product.specifications === "object" && !Array.isArray(product.specifications)
    ? Object.entries(product.specifications)
    : [];
  return specifications.filter(([name, value]) => name.trim().toLowerCase() !== "model" && value !== null && value !== undefined && String(value).trim()).length;
}

export function AdminPage({ adminUserId, role, storeSettings, onStoreSettingsChanged, onNotificationSettingsChanged, onCatalogVisibilityChanged }) {
  const PRODUCT_PAGE_SIZE = 15;
  const PRODUCT_HISTORY_PAGE_SIZE = 8;
  const isStaff = role === "staff";
  const [tab, setTab] = useState(isStaff ? "orders" : "overview");
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [banners, setBanners] = useState([]);
  const [orders, setOrders] = useState([]);
  const [users, setUsers] = useState([]);
  const [customerReviews, setCustomerReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [selectedProductIds, setSelectedProductIds] = useState([]);
  const [showProductHistory, setShowProductHistory] = useState(false);
  const [productHistory, setProductHistory] = useState([]);
  const [productHistoryPage, setProductHistoryPage] = useState(1);
  const [productHistoryLoading, setProductHistoryLoading] = useState(false);
  const [productHistoryError, setProductHistoryError] = useState("");
  const [productEditorOpen, setProductEditorOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [productForm, setProductForm] = useState({ name: "", model: "", description: "", price: "", stock: "", discount: "", image: "", category: "", specifications: [] });
  const [quickProductDrafts, setQuickProductDrafts] = useState({});
  const [savingQuickProductId, setSavingQuickProductId] = useState(null);
  const [categoryForm, setCategoryForm] = useState({ name: "", image: "" });
  const [editingCategory, setEditingCategory] = useState(null);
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
  const [productStatusFilter, setProductStatusFilter] = useState("all");
  const [productPage, setProductPage] = useState(1);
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
  const productEditorRowRef = useRef(null);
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

  useEffect(() => {
    if (productEditorOpen && editingProduct) {
      productEditorRowRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [productEditorOpen, editingProduct]);

  useEffect(() => {
    if (!message) return undefined;
    const timeoutId = window.setTimeout(() => setMessage(""), 3000);
    return () => window.clearTimeout(timeoutId);
  }, [message]);

  const setNotice = (text, type = "success") => {
    setMessage(text);
    setMessageType(type);
  };

  async function loadProductHistory() {
    setProductHistoryLoading(true);
    setProductHistoryError("");
    setProductHistoryPage(1);
    try {
      const { data, error } = await supabase.from("product_activity_log")
        .select("id,product_id,product_name,action,actor_email,previous_data,new_data,created_at")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(100);
      if (error) throw error;
      setProductHistory(data || []);
    } catch (error) {
      setProductHistoryError(error.message || "Could not load product activity.");
      setNotice(error.message || "Could not load product activity.", "error");
    } finally {
      setProductHistoryLoading(false);
    }
  }

  async function toggleProductHistory() {
    const shouldOpen = !showProductHistory;
    setShowProductHistory(shouldOpen);
    if (shouldOpen) await loadProductHistory();
  }

  async function refresh() {
    if (refreshInProgress.current) return;
    refreshInProgress.current = true;
    try {
      const [productResult, categoryResult, brandResult, bannerResult, orderResult, userResult, notificationResult, reviewResult] = await Promise.all([
        fetchAllPages((from, to) => supabase.from("products").select("*").order("name").order("id").range(from, to)),
        supabase.from("categories").select("*").order("name"),
        supabase.from("brands").select("*").order("sort_order").order("name"),
        isStaff ? Promise.resolve({ data: [], error: null }) : supabase.from("banners").select("*").order("sort_order").order("id"),
        supabase.from("orders").select("*, order_items(*)").order("created_at", { ascending: false }),
        isStaff
          ? supabase.from("profiles").select("id,email,name,phone,created_at").order("created_at", { ascending: false })
          : supabase.from("profiles").select("*").order("created_at", { ascending: false }),
        isStaff
          ? supabase.from("store_whatsapp_status").select("id,whatsapp_enabled").eq("id", 1).maybeSingle()
          : supabase.from("store_notification_settings").select("*").eq("id", 1).maybeSingle(),
        isStaff
          ? Promise.resolve({ data: [], error: null })
          : fetchAllPages((from, to) => supabase.from("product_reviews")
            .select("id,product_id,user_id,rating,review,created_at")
            .order("created_at", { ascending: false })
            .order("id", { ascending: false })
            .range(from, to)),
      ]);
      const failedResult = [productResult, categoryResult, brandResult, bannerResult, orderResult, userResult, notificationResult, reviewResult].find((result) => result.error);
      if (failedResult) {
        setNotice(failedResult.error.message, "error");
      } else {
        setProducts(productResult.data || []);
        setSelectedProductIds((current) => current.filter((id) => (productResult.data || []).some((product) => product.id === id)));
        setCategories(categoryResult.data || []);
        setBrands(brandResult.data || []);
        setBanners(bannerResult.data || []);
        setOrders(orderResult.data || []);
        setUsers(userResult.data || []);
        setCustomerReviews(reviewResult.data || []);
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

  useEffect(() => {
    setProductPage(1);
  }, [productSearch, productCategory, stockFilter, productStatusFilter]);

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
    const matchesStatus = productStatusFilter === "all" ||
      (productStatusFilter === "active" && product.is_active) ||
      (productStatusFilter === "disabled" && !product.is_active);
    return matchesSearch && matchesCategory && matchesStock && matchesStatus;
  });
  const productPageCount = Math.ceil(filteredProducts.length / PRODUCT_PAGE_SIZE);
  const currentProductPage = Math.min(productPage, Math.max(1, productPageCount));
  const pagedFilteredProducts = filteredProducts.slice(
    (currentProductPage - 1) * PRODUCT_PAGE_SIZE,
    currentProductPage * PRODUCT_PAGE_SIZE,
  );
  const productHistoryPageCount = Math.ceil(productHistory.length / PRODUCT_HISTORY_PAGE_SIZE);
  const currentProductHistoryPage = Math.min(productHistoryPage, Math.max(1, productHistoryPageCount));
  const pagedProductHistory = productHistory.slice(
    (currentProductHistoryPage - 1) * PRODUCT_HISTORY_PAGE_SIZE,
    currentProductHistoryPage * PRODUCT_HISTORY_PAGE_SIZE,
  );
  const selectedProducts = products.filter((product) => selectedProductIds.includes(product.id));
  const allVisibleProductsSelected = pagedFilteredProducts.length > 0 &&
    pagedFilteredProducts.every((product) => selectedProductIds.includes(product.id));
  const customerById = new Map(users.map((user) => [user.id, user]));
  const productById = new Map(products.map((product) => [product.id, product]));
  const reviewsByCustomer = new Map();
  customerReviews.forEach((review) => {
    const reviews = reviewsByCustomer.get(review.user_id) || [];
    reviews.push(review);
    reviewsByCustomer.set(review.user_id, reviews);
  });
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
  const isTeamAccount = (user) => user.role === "staff" || user.role === "admin" || user.is_admin;
  const teamUsers = users.filter(isTeamAccount);
  const customerUsers = users.filter((user) => !isTeamAccount(user));
  const filteredUsers = customerUsers.filter((user) =>
    `${user.name || ""} ${user.email || ""} ${user.phone || ""} ${user.city || ""}`.toLowerCase().includes(userSearch.toLowerCase()),
  );
  const tabs = isStaff
    ? [
      { id: "products", label: "Products", count: products.length },
      { id: "brands", label: "Brands", count: brands.length },
      { id: "orders", label: "Orders", count: pendingOrders.length },
    ]
    : [
      { id: "overview", label: "Overview" },
      { id: "products", label: "Products", count: products.length },
      { id: "categories", label: "Categories", count: categories.length },
      { id: "brands", label: "Brands", count: brands.length },
      { id: "banners", label: "Banners", count: banners.filter((banner) => banner.placement !== "editorial").length },
      { id: "orders", label: "Orders", count: pendingOrders.length },
      { id: "customers", label: "Customers", count: customerUsers.length },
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
        const name = cleanProductName(row.name);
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
        if (isStaff) {
          throw new Error("Your staff access does not include category management. Ask an admin to create the missing categories first.");
        }
        const { error: categoryError } = await supabase.from("categories").insert(newCategories);
        if (categoryError) throw categoryError;
      }

      const { error: productError } = await supabase.from("products").insert(rows);
      if (productError) throw productError;
      setNotice(`Imported ${rows.length} products successfully.`);
      await refresh();
      if (showProductHistory) await loadProductHistory();
    } catch (importError) {
      setNotice(importError.message, "error");
    } finally {
      setImporting(false);
    }
  }

  async function saveProduct(event) {
    event.preventDefault();
    const name = cleanProductName(productForm.name);
    if (!name) {
      setNotice("Enter a product name after removing the store prefix.", "error");
      return;
    }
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
    if (specificationNames.includes("model")) {
      setNotice("Enter the model in the Model field instead of adding it as a specification.", "error");
      return;
    }
    if (new Set(specificationNames).size !== specificationNames.length) {
      setNotice("Specification names must be unique.", "error");
      return;
    }
    setSaving(true);
    const specifications = Object.fromEntries(specificationEntries);
    if (productForm.model.trim()) specifications.Model = productForm.model.trim();
    const payload = {
      name,
      description: productForm.description,
      price,
      stock,
      discount,
      image: productForm.image,
      category: productForm.category,
      specifications,
    };
    const result = editingProduct
      ? await supabase.from("products").update(payload).eq("id", editingProduct.id)
      : await supabase.from("products").insert(payload);
    if (result.error) {
      setNotice(result.error.message, "error");
    } else {
      setNotice(editingProduct ? "Product updated." : "Product added.");
      setProductForm({ name: "", model: "", description: "", price: "", stock: "", discount: "", image: "", category: "", specifications: [] });
      setEditingProduct(null);
      setProductEditorOpen(false);
      await refresh();
      if (showProductHistory) await loadProductHistory();
    }
    setSaving(false);
  }

  function editProduct(product) {
    const quickDraft = quickProductDrafts[product.id];
    setEditingProduct(product);
    setProductForm({
      name: cleanProductName(product.name),
      model: getProductModel(product),
      description: product.description || "",
      price: quickDraft?.price ?? product.price ?? "",
      stock: quickDraft?.stock ?? product.stock ?? "",
      discount: quickDraft?.discount ?? product.discount ?? "",
      image: product.image || "",
      category: product.category || "",
      specifications: product.specifications && typeof product.specifications === "object" && !Array.isArray(product.specifications)
        ? Object.entries(product.specifications)
          .filter(([name]) => name.trim().toLowerCase() !== "model")
          .map(([name, value]) => ({ name, value: String(value) }))
        : [],
    });
    setQuickProductDrafts((current) => {
      const next = { ...current };
      delete next[product.id];
      return next;
    });
    setProductEditorOpen(true);
  }

  function startNewProduct() {
    setEditingProduct(null);
    setProductForm({ name: "", model: "", description: "", price: "", stock: "", discount: "", image: "", category: "", specifications: [] });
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
      if (showProductHistory) await loadProductHistory();
    } catch (error) {
      setNotice(error.message, "error");
    } finally {
      setSavingQuickProductId(null);
    }
  }

  async function deleteProducts(ids) {
    const targets = products.filter((product) => ids.includes(product.id));
    if (!targets.length) return;
    const names = targets.slice(0, 5).map((product) => cleanProductName(product.name)).join(", ");
    const remaining = targets.length > 5 ? ` and ${targets.length - 5} more` : "";
    const prompt = targets.length === 1
      ? `Delete "${names}"? This cannot be undone.`
      : `Permanently delete ${targets.length} products?\n\n${names}${remaining}\n\nThis cannot be undone.`;
    if (!window.confirm(prompt)) return;
    setSaving(true);
    try {
      const { error } = await supabase.from("products").delete().in("id", targets.map((product) => product.id));
      if (error) throw error;
      const deletedIds = targets.map((product) => product.id);
      setSelectedProductIds((current) => current.filter((id) => !deletedIds.includes(id)));
      setNotice(targets.length === 1 ? "Product deleted." : `${targets.length} products deleted.`);
      await refresh();
      if (showProductHistory) await loadProductHistory();
    } catch (error) {
      setNotice(error.message || "Could not delete the selected products.", "error");
    } finally {
      setSaving(false);
    }
  }

  function deleteProduct(id) {
    return deleteProducts([id]);
  }

  async function toggleProductVisibility(product) {
    const isActive = !product.is_active;
    if (isActive && Number(product.price) <= 0) {
      setNotice("Set a price above zero before activating this product.", "error");
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase.from("products").update({ is_active: isActive }).eq("id", product.id);
      if (error) throw error;
      setProducts((current) => current.map((item) => item.id === product.id ? { ...item, is_active: isActive } : item));
      const catalogRefreshed = await onCatalogVisibilityChanged();
      setNotice(catalogRefreshed
        ? `${cleanProductName(product.name)} is now ${isActive ? "active" : "disabled"} on the storefront.`
        : "Product visibility was saved, but storefront data could not be refreshed.");
      if (showProductHistory) await loadProductHistory();
    } catch (error) {
      setNotice(error.message || "Could not update product visibility.", "error");
    } finally {
      setSaving(false);
    }
  }

  function toggleProductSelection(id) {
    setSelectedProductIds((current) => current.includes(id)
      ? current.filter((selectedId) => selectedId !== id)
      : [...current, id]);
  }

  function toggleVisibleProductSelection() {
    const visibleIds = pagedFilteredProducts.map((product) => product.id);
    const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedProductIds.includes(id));
    setSelectedProductIds((current) => allVisibleSelected
      ? current.filter((id) => !visibleIds.includes(id))
      : [...new Set([...current, ...visibleIds])]);
  }

  async function saveCategory(event) {
    event.preventDefault();
    const name = categoryForm.name.trim();
    if (!name) {
      setNotice("Enter a category name.", "error");
      return;
    }
    if (categories.some((category) => category.id !== editingCategory?.id && category.name.trim().toLowerCase() === name.toLowerCase())) {
      setNotice("A category with this name already exists.", "error");
      return;
    }
    setSaving(true);
    try {
      const values = { name, image: categoryForm.image.trim() || null };
      const result = editingCategory
        ? await supabase.from("categories").update(values).eq("id", editingCategory.id)
        : await supabase.from("categories").insert(values);
      if (result.error) throw result.error;
      const wasEditing = Boolean(editingCategory);
      setCategoryForm({ name: "", image: "" });
      setEditingCategory(null);
      const catalogRefreshed = await onCatalogVisibilityChanged();
      setNotice(catalogRefreshed
        ? wasEditing ? "Category updated." : "Category added."
        : "Category saved, but storefront data could not be refreshed.", catalogRefreshed ? "success" : "error");
      await refresh();
    } catch (error) {
      setNotice(error.message || "Could not save category.", "error");
    } finally {
      setSaving(false);
    }
  }

  function editCategory(category) {
    setEditingCategory(category);
    setCategoryForm({ name: category.name, image: category.image || "" });
  }

  function resetCategoryForm() {
    setEditingCategory(null);
    setCategoryForm({ name: "", image: "" });
  }

  async function toggleCategoryVisibility(category) {
    const isActive = !category.is_active;
    setSaving(true);
    try {
      const { error } = await supabase.from("categories").update({ is_active: isActive }).eq("id", category.id);
      if (error) throw error;
      setCategories((current) => current.map((item) => item.id === category.id ? { ...item, is_active: isActive } : item));
      const catalogRefreshed = await onCatalogVisibilityChanged();
      setNotice(catalogRefreshed
        ? `${category.name} is now ${isActive ? "active" : "disabled"} on the storefront.`
        : "Category visibility was saved, but storefront data could not be refreshed.");
    } catch (error) {
      setNotice(error.message || "Could not update category visibility.", "error");
    } finally {
      setSaving(false);
    }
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

  function renderProductEditor(isInline = false) {
    return <form className={`admin-panel admin-product-editor${isInline ? " admin-product-editor-inline" : ""}`} onSubmit={saveProduct}>
      <div className="admin-panel-heading"><div><span>{editingProduct ? "UPDATE ITEM" : "NEW ITEM"}</span><h3>{editingProduct ? "Edit product" : "Add a product"}</h3></div><button type="button" className="admin-icon-button" onClick={() => { setProductEditorOpen(false); setEditingProduct(null); }}>×</button></div>
      <div className="admin-form-grid">
        <label>Product name<input value={productForm.name} onChange={(event) => setProductForm({ ...productForm, name: event.target.value })} required /></label>
        <label>Category<select value={productForm.category} onChange={(event) => setProductForm({ ...productForm, category: event.target.value })} required><option value="">Choose category</option>{categories.filter((category) => category.is_active || category.name === productForm.category).map((category) => <option key={category.id} value={category.name}>{category.name}{category.is_active ? "" : " (Disabled)"}</option>)}</select></label>
        <label>Model<input value={productForm.model} onChange={(event) => setProductForm({ ...productForm, model: event.target.value })} placeholder="e.g. Galaxy A55 5G" /></label>
        <label>Price (₹)<input type="number" min="0.01" step="0.01" value={productForm.price} onChange={(event) => setProductForm({ ...productForm, price: event.target.value })} required /></label>
        <label>Stock quantity<input type="number" min="0" step="1" value={productForm.stock} onChange={(event) => setProductForm({ ...productForm, stock: event.target.value })} required /></label>
        <label>Discount (%)<input type="number" min="0" max="100" step="1" value={productForm.discount} onChange={(event) => setProductForm({ ...productForm, discount: event.target.value })} /></label>
        <label>Image URL or filename<input value={productForm.image} onChange={(event) => setProductForm({ ...productForm, image: event.target.value })} placeholder="https://… or product.jpg" /></label>
        <label className="admin-form-wide">Description<textarea value={productForm.description} onChange={(event) => setProductForm({ ...productForm, description: event.target.value })} /></label>
        <div className="admin-specification-editor admin-form-wide">
          <div className="admin-specification-heading"><strong>Product specifications</strong><span>Add details such as brand, display, memory, storage, or colour. Enter the model above.</span></div>
          {productForm.specifications.map((specification, index) => <div className="admin-specification-row" key={index}>
            <label>Specification<input value={specification.name} onChange={(event) => setProductForm((current) => ({ ...current, specifications: current.specifications.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item) }))} placeholder="e.g. Brand" /></label>
            <label>Value<input value={specification.value} onChange={(event) => setProductForm((current) => ({ ...current, specifications: current.specifications.map((item, itemIndex) => itemIndex === index ? { ...item, value: event.target.value } : item) }))} placeholder="e.g. ASUS" /></label>
            <button type="button" className="admin-remove-specification" onClick={() => setProductForm((current) => ({ ...current, specifications: current.specifications.filter((_item, itemIndex) => itemIndex !== index) }))}>Remove</button>
          </div>)}
          <button type="button" className="secondary-button admin-add-specification" onClick={() => setProductForm((current) => ({ ...current, specifications: [...current.specifications, { name: "", value: "" }] }))}>＋ Add specification</button>
        </div>
      </div>
      <div className="admin-editor-actions"><button type="button" className="secondary-button" onClick={() => { setProductEditorOpen(false); setEditingProduct(null); }}>Cancel</button><button className="primary-button" disabled={saving}>{saving ? "Saving…" : editingProduct ? "Save changes" : "Create product"}</button></div>
    </form>;
  }

  return (
    <main className="page admin-page">
      <header className="admin-header">
        <div className="admin-header-copy">
          <Link className="admin-brand" to="/" aria-label={`${storeSettings.store_name} storefront`}><img src={storeSettings.logo_url || defaultStoreSettings.logo_url} alt={storeSettings.store_name || defaultStoreSettings.store_name} /></Link>
          <div className="admin-header-text">
            <span className="admin-eyebrow">STORE CONTROL CENTER</span>
            <h1>{isStaff ? "Staff dashboard" : "Admin dashboard"}</h1>
            <p>{isStaff ? "Manage orders, products, and brands." : "Manage your catalog, orders, and customer operations."}</p>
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
          {message && <div className={`admin-notice ${messageType}`} role={messageType === "error" ? "alert" : "status"}>{message}<button onClick={() => setNotice("")} aria-label="Dismiss message">×</button></div>}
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
                {selectedProducts.length > 0 && <button className="admin-row-delete" type="button" onClick={() => void deleteProducts(selectedProducts.map((product) => product.id))} disabled={saving}>Delete selected ({selectedProducts.length})</button>}
                <button className="primary-button" onClick={startNewProduct}>＋ Add product</button>
              </div></div>
              {productEditorOpen && !editingProduct && renderProductEditor()}
              <div className="admin-toolbar">
                <label className="admin-search"><span>⌕</span><input aria-label="Search products" placeholder="Search products…" value={productSearch} onChange={(event) => setProductSearch(event.target.value)} /></label>
                <select aria-label="Filter by category" value={productCategory} onChange={(event) => setProductCategory(event.target.value)}><option value="">All categories</option>{categories.map((category) => <option key={category.id} value={category.name}>{category.name}</option>)}</select>
                <select aria-label="Filter by stock" value={stockFilter} onChange={(event) => setStockFilter(event.target.value)}><option value="all">Any stock</option><option value="available">In stock</option><option value="low">Low stock (1–5)</option><option value="attention">Low or out (0–5)</option><option value="out">Out of stock</option></select>
                <select aria-label="Filter by product status" value={productStatusFilter} onChange={(event) => setProductStatusFilter(event.target.value)}><option value="all">All statuses</option><option value="active">Active</option><option value="disabled">Disabled</option></select>
              </div>
              <div className="admin-panel admin-table-wrap"><table className="admin-data-table admin-products-table"><thead><tr><th><label className="admin-select-all"><input type="checkbox" aria-label="Select all visible products" checked={allVisibleProductsSelected} onChange={toggleVisibleProductSelection} disabled={!pagedFilteredProducts.length || saving} /><span>Select</span></label></th><th>Product</th><th>Model / specs</th><th>Category</th><th>Price</th><th>Inventory</th><th>Discount</th><th>Actions</th></tr></thead><tbody>
                {pagedFilteredProducts.map((product) => {
                  const draft = quickProductDrafts[product.id];
                  const values = draft || { price: String(product.price), stock: String(product.stock), discount: String(product.discount || 0) };
                  const hasChanges = draft && (
                    Number(draft.price) !== Number(product.price) ||
                    Number(draft.stock) !== Number(product.stock) ||
                    Number(draft.discount) !== Number(product.discount || 0)
                  );
                  const stock = Number(values.stock);
                  return <React.Fragment key={product.id}><tr>
                    <td><input type="checkbox" aria-label={`Select ${cleanProductName(product.name)}`} checked={selectedProductIds.includes(product.id)} onChange={() => toggleProductSelection(product.id)} disabled={saving} /></td>
                    <td><div className="admin-product-cell"><Image product={product} /><div><strong>{cleanProductName(product.name)}</strong><span className={`admin-catalog-status ${product.is_active ? "active" : "disabled"}`}>{product.is_active ? "Active" : "Disabled"}</span></div></div></td>
                    <td><div className="admin-product-spec-summary"><strong>{getProductModel(product) || "—"}</strong><span>{getProductSpecificationCount(product)} {getProductSpecificationCount(product) === 1 ? "spec" : "specs"}</span></div></td>
                    <td>{product.category || "—"}</td>
                    <td><label className="admin-inline-control"><span>₹</span><input aria-label={`${product.name} price`} type="number" min="0.01" step="0.01" value={values.price} onChange={(event) => updateQuickProductDraft(product, "price", event.target.value)} disabled={savingQuickProductId === product.id} /></label></td>
                    <td><div className="admin-inline-stock"><input aria-label={`${product.name} stock`} type="number" min="0" step="1" value={values.stock} onChange={(event) => updateQuickProductDraft(product, "stock", event.target.value)} disabled={savingQuickProductId === product.id} /><span className={`admin-stock-badge ${stock === 0 ? "out" : stock <= 5 ? "low" : ""}`}>{stock === 0 ? "Out" : `${values.stock} in stock`}</span></div></td>
                    <td><label className="admin-inline-control"><input aria-label={`${product.name} discount`} type="number" min="0" max="100" step="1" value={values.discount} onChange={(event) => updateQuickProductDraft(product, "discount", event.target.value)} disabled={savingQuickProductId === product.id} /><span>%</span></label></td>
                    <td><div className="admin-row-actions">
                      {hasChanges && <><button className="admin-row-save" onClick={() => saveQuickProduct(product)} disabled={savingQuickProductId !== null}>{savingQuickProductId === product.id ? "Saving…" : "Save values"}</button><button onClick={() => discardQuickProductDraft(product.id)} disabled={savingQuickProductId === product.id}>Cancel</button></>}
                      <button onClick={() => void toggleProductVisibility(product)} disabled={saving || savingQuickProductId === product.id}>{product.is_active ? "Disable" : "Activate"}</button>
                      <button onClick={() => editProduct(product)} disabled={saving || savingQuickProductId === product.id}>Edit details</button><button className="danger" onClick={() => deleteProduct(product.id)} disabled={saving || savingQuickProductId === product.id}>Delete</button>
                    </div></td>
                  </tr>{productEditorOpen && editingProduct?.id === product.id && <tr className="admin-product-edit-row" ref={productEditorRowRef}><td colSpan="8">{renderProductEditor(true)}</td></tr>}</React.Fragment>;
                })}
                {!filteredProducts.length && <tr><td className="admin-table-empty" colSpan="8">No products match these filters.</td></tr>}
              </tbody></table></div>
              {productPageCount > 1 && <nav className="admin-pagination" aria-label="Product pages">
                <button type="button" onClick={() => setProductPage(currentProductPage - 1)} disabled={currentProductPage === 1}>Previous</button>
                <span>Page {currentProductPage} of {productPageCount}</span>
                <button type="button" onClick={() => setProductPage(currentProductPage + 1)} disabled={currentProductPage === productPageCount}>Next</button>
              </nav>}
            </section>}

            {tab === "categories" && <section className="admin-view">
              <div className="admin-section-heading"><div><span>CATALOG ORGANIZATION</span><h2>Categories <small>{categories.length}</small></h2></div></div>
              <form className="admin-panel admin-category-form" onSubmit={saveCategory}>
                <div className="admin-panel-heading"><div><span>{editingCategory ? "EDIT COLLECTION" : "NEW COLLECTION"}</span><h3>{editingCategory ? `Update ${editingCategory.name}` : "Create a category"}</h3></div></div>
                <div className="admin-category-fields">
                  <label>Category name<input value={categoryForm.name} onChange={(event) => setCategoryForm({ ...categoryForm, name: event.target.value })} required /></label>
                  <label>Image URL or filename<input value={categoryForm.image} onChange={(event) => setCategoryForm({ ...categoryForm, image: event.target.value })} placeholder="https://… or /images/category.jpg" /><small>Use a direct image link, a site path, or a filename inside /images.</small></label>
                  <div className="admin-category-form-actions">
                    <button className="primary-button" disabled={saving}>{saving ? "Saving…" : editingCategory ? "Save category" : "Add category"}</button>
                    {editingCategory && <button type="button" className="secondary-button" onClick={resetCategoryForm} disabled={saving}>Cancel</button>}
                  </div>
                </div>
              </form>
              <div className="admin-category-grid">{categories.map((category) => <article className="admin-category-card" key={category.id}><div><span className="admin-category-mark">{category.name.slice(0, 1).toUpperCase()}</span><div><h3>{category.name}</h3><span>{products.filter((product) => product.category === category.name).length} products · </span><span className={`admin-catalog-status ${category.is_active ? "active" : "disabled"}`}>{category.is_active ? "Active" : "Disabled"}</span></div></div><div className="admin-row-actions"><button onClick={() => editCategory(category)} disabled={saving}>Edit</button><button onClick={() => void toggleCategoryVisibility(category)} disabled={saving}>{category.is_active ? "Disable" : "Activate"}</button><button className="danger" onClick={() => deleteCategory(category)} disabled={saving}>Delete</button></div></article>)}</div>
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
              <div className="admin-section-heading"><div><span>HOMEPAGE CONTENT</span><h2>Banners <small>{banners.filter((banner) => banner.placement !== "editorial").length}</small></h2></div><p className="admin-order-review-note">Add image-only slides, set where each image links, and manage its visibility and order.</p></div>
              <form className="admin-panel admin-banner-form" onSubmit={saveBanner}>
                <div className="admin-panel-heading"><div><span>{editingBanner ? "EDIT SLIDE" : "NEW SLIDE"}</span><h3>{editingBanner ? "Update homepage banner" : "Create a homepage banner"}</h3></div></div>
                <div className="admin-banner-fields">
                  <label>Image URL or public path<input value={bannerForm.imageUrl} onChange={(event) => setBannerForm({ ...bannerForm, imageUrl: event.target.value })} placeholder="/images/promotion.jpg or https://…" required /><small>Recommended: 1600 × 500 px (3.2:1). Displayed full-width at its original aspect ratio. Use Edit on a banner below to update it.</small></label>
                  <label>Click destination<select value={bannerForm.targetUrl} onChange={(event) => setBannerForm({ ...bannerForm, targetUrl: event.target.value })} required>{!bannerDestinations.some((destination) => destination.path === bannerForm.targetUrl) && <option value={bannerForm.targetUrl}>Current destination: {bannerForm.targetUrl}</option>}{bannerDestinations.map((destination) => <option value={destination.path} key={destination.path}>{destination.label}</option>)}</select></label>
                  <label>Display order<input type="number" min="0" step="1" value={bannerForm.sortOrder} onChange={(event) => setBannerForm({ ...bannerForm, sortOrder: event.target.value })} required /></label>
                  <label className="admin-banner-active"><input type="checkbox" checked={bannerForm.isActive} onChange={(event) => setBannerForm({ ...bannerForm, isActive: event.target.checked })} /> Show on homepage</label>
                  <div className="admin-banner-form-actions"><button className="primary-button" disabled={saving}>{saving ? "Saving…" : editingBanner ? "Save banner" : "Add banner"}</button>{editingBanner && <button type="button" className="admin-row-delete" onClick={resetBannerForm} disabled={saving}>Cancel</button>}</div>
                </div>
              </form>
              <div className="admin-banner-grid">{banners.filter((banner) => banner.placement !== "editorial").map((banner) => <article className="admin-banner-card" key={banner.id}>
                <img src={banner.image_url} alt="" />
                <div className="admin-banner-preview"><span>{banner.is_active ? "Live on homepage" : "Hidden"}</span><strong>Destination</strong><small>{banner.target_url}</small><small>Slide {banner.sort_order + 1}</small></div>
                <div className="admin-banner-meta"><div className="admin-row-actions"><button onClick={() => editBanner(banner)}>Edit</button><button onClick={() => toggleBannerVisibility(banner)}>{banner.is_active ? "Hide" : "Show"}</button><button className="danger" onClick={() => deleteBanner(banner)}>Delete</button></div></div>
              </article>)}</div>
              {!banners.some((banner) => banner.placement !== "editorial") && <div className="admin-panel admin-empty">No banners configured. Add your first homepage slide above.</div>}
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
              <div className="admin-section-heading"><div><span>PEOPLE</span><h2>Customers <small>{customerUsers.length}</small></h2></div></div>
              <div className="admin-toolbar"><label className="admin-search"><span>⌕</span><input aria-label="Search customers" placeholder="Search name, email or city…" value={userSearch} onChange={(event) => setUserSearch(event.target.value)} /></label></div>
              <div className="admin-panel admin-table-wrap"><table className="admin-data-table admin-customers-table"><thead><tr><th>Customer</th><th>Contact</th><th>Location</th><th>Joined</th><th>Reviews</th></tr></thead><tbody>
                {filteredUsers.map((user) => {
                  const userReviews = reviewsByCustomer.get(user.id) || [];
                  return <tr key={user.id}>
                    <td><div className="admin-customer-cell"><span>{(user.name || user.email || "?").slice(0, 1).toUpperCase()}</span><strong>{user.name || "New customer"}</strong></div></td>
                    <td>{user.email || user.phone || "—"}</td>
                    <td>{[user.city, user.state].filter(Boolean).join(", ") || "—"}</td>
                    <td>{user.created_at ? new Date(user.created_at).toLocaleDateString("en-IN") : "—"}</td>
                    <td>{userReviews.length ? <details className="admin-customer-reviews">
                      <summary>{userReviews.length} {userReviews.length === 1 ? "review" : "reviews"}</summary>
                      <div>{userReviews.map((review) => {
                        const product = productById.get(review.product_id);
                        return <article className="admin-customer-review-entry" key={review.id}>
                          <div><strong>{product ? cleanProductName(product.name) : "Product unavailable"}</strong><span>{review.rating}/5 · {new Date(review.created_at).toLocaleDateString("en-IN")}</span></div>
                          <p>{review.review}</p>
                        </article>;
                      })}</div>
                    </details> : <span className="admin-customer-no-reviews">No reviews</span>}</td>
                  </tr>;
                })}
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
                  <section className="admin-panel admin-product-history">
                    <div className="admin-panel-heading"><div><span>PRODUCT AUDIT</span><h3>Product history</h3></div><button className="secondary-button" type="button" onClick={() => void toggleProductHistory()} aria-expanded={showProductHistory}>{showProductHistory ? "Hide history" : "View history"}</button></div>
                    {showProductHistory ? productHistoryLoading ? <p className="admin-empty">Loading product history…</p>
                      : productHistoryError ? <p className="form-error" role="alert">{productHistoryError}</p>
                        : !productHistory.length ? <p className="admin-empty">No product activity recorded yet.</p>
                          : <div className="admin-product-history-list">{pagedProductHistory.map((entry) => {
                            const before = entry.previous_data || {};
                            const after = entry.new_data || {};
                            const snapshot = entry.action === "deleted" ? before : after;
                            const fields = entry.action === "updated"
                              ? [...new Set([...Object.keys(before), ...Object.keys(after)])]
                                .filter((field) => field !== "id" && field !== "created_at" && JSON.stringify(before[field]) !== JSON.stringify(after[field]))
                              : Object.keys(snapshot).filter((field) => field !== "id" && field !== "created_at");
                            return <details className="admin-product-history-entry" key={entry.id}>
                              <summary>
                                <span className={`admin-product-history-action ${entry.action}`}>{entry.action}</span>
                                <strong>{cleanProductName(entry.product_name)}</strong>
                                <span>{entry.actor_email || "System / background process"}</span>
                                <time>{new Date(entry.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</time>
                              </summary>
                              <div className="admin-product-history-fields">{fields.map((field) => {
                                const value = (item) => item === null || item === undefined || item === "" ? "—" : typeof item === "string" ? item : JSON.stringify(item);
                                return <p key={field}><strong>{field.replace(/_/g, " ")}</strong><span>{entry.action === "updated" ? `${value(before[field])} → ${value(after[field])}` : value(snapshot[field])}</span></p>;
                              })}</div>
                            </details>;
                          })}</div>
                      : <p className="admin-empty">View the latest 100 product changes, including checkout stock updates.</p>}
                    {showProductHistory && productHistoryPageCount > 1 && <nav className="admin-pagination" aria-label="Product history pages">
                      <button type="button" onClick={() => setProductHistoryPage(currentProductHistoryPage - 1)} disabled={currentProductHistoryPage === 1}>Previous</button>
                      <span>Page {currentProductHistoryPage} of {productHistoryPageCount}</span>
                      <button type="button" onClick={() => setProductHistoryPage(currentProductHistoryPage + 1)} disabled={currentProductHistoryPage === productHistoryPageCount}>Next</button>
                    </nav>}
                  </section>
                  <section className="admin-panel admin-team-panel">
                    <div className="admin-panel-heading"><div><span>ACCESS MANAGEMENT</span><h3>Admin and staff</h3></div><small>{teamUsers.length} accounts</small></div>
                    {teamUsers.length
                      ? <div className="admin-team-list">{teamUsers.map((user) => {
                        const teamRole = user.role === "staff" ? "Staff" : "Admin";
                        return <article className="admin-team-member" key={user.id}>
                          <span className="admin-team-avatar">{(user.name || user.email || "?").slice(0, 1).toUpperCase()}</span>
                          <div><strong>{user.name || "Team member"}</strong><span>{user.email || user.phone || "Contact unavailable"}</span></div>
                          <span className={`admin-access-badge ${teamRole === "Staff" ? "staff" : ""}`}>{teamRole}</span>
                        </article>;
                      })}</div>
                      : <p className="admin-empty">No admin or staff accounts found.</p>}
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
