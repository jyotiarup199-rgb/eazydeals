export const currency = (value) => `₹${Number(value || 0).toLocaleString("en-IN")}`;

export async function fetchAllPages(fetchPage, pageSize = 1000) {
  const rows = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await fetchPage(from, from + pageSize - 1);
    if (error) return { data: null, error };
    const page = data || [];
    rows.push(...page);
    if (page.length < pageSize) return { data: rows, error: null };
  }
}

export const cleanProductName = (name) => {
  const value = String(name || "").trim();
  return value
    .replace(/^Find\s*my\s*Gears(?:[\s:|–—_-]+)?/i, "")
    .trim();
};

export function cleanProductModel(model) {
  return String(model || "")
    .split("|")
    .map((variant) => variant.replace(/\s+\(\d+\)\s*$/, "").trim())
    .filter(Boolean)
    .join(" | ");
}

export function publicImageSource(imagePath) {
  const value = String(imagePath || "").trim().replace(/^["']|["']$/g, "");
  if (!value) return "";
  if (value.startsWith("//")) return `https:${value}`;
  if (/^www\./i.test(value)) return `https://${value}`;
  if (/^https?:\/\//i.test(value) || (value.startsWith("/") && !value.startsWith("//"))) return value;
  const relativePath = value.replace(/^\/?images[\\/]/i, "").replace(/\\/g, "/");
  return `/images/${relativePath.split("/").map(encodeURIComponent).join("/")}`;
}

export const turnstileSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY || "";

export const defaultStoreSettings = {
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

export const defaultNotificationSettings = { id: 1, whatsapp_enabled: false, whatsapp_admin_phone: "" };

export const defaultHeroSlides = [
  { image: "/images/electronics.jpg", target: "/deals" },
  { image: "/images/laptop.jpg", target: "/search?q=electronics" },
  { image: "/images/home.jpg", target: "/search?q=home" },
];

export function brandLogoSource(logoUrl) {
  const value = String(logoUrl || "").trim();
  if (/^https?:\/\//i.test(value) || value.startsWith("/")) return value;
  return value ? `/images/brands/${encodeURIComponent(value)}` : "";
}

export function editDistanceAtMostOne(left, right) {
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

export function searchProducts(products, searchTerm) {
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

export const orderStatusTransitions = {
  "Payment Verified": ["Order Placed", "Cancelled"],
  "Order Placed": ["Shipped", "Cancelled"],
  Shipped: ["Delivered", "Cancelled"],
};

export const isOrderPaymentVerified = (order) =>
  Boolean(order.payment_verified_at) ||
  ["Payment Verified", "Order Placed", "Shipped", "Delivered"].includes(order.status);

export async function sendOrderWhatsAppAlert(orderId, accessToken) {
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
