import assert from "node:assert/strict";
import { test } from "node:test";
import orderNotification from "../netlify/functions/order-notification.js";

const environmentKeys = [
  "SUPABASE_URL",
  "SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "WHATSAPP_PHONE_NUMBER_ID",
  "WHATSAPP_ACCESS_TOKEN",
  "WHATSAPP_TEMPLATE_NAME",
  "WHATSAPP_TEMPLATE_LANGUAGE",
  "WHATSAPP_GRAPH_API_VERSION",
];

function configureEnvironment() {
  const previous = Object.fromEntries(environmentKeys.map((key) => [key, process.env[key]]));
  Object.assign(process.env, {
    SUPABASE_URL: "https://supabase.example",
    SUPABASE_ANON_KEY: "anon",
    SUPABASE_SERVICE_ROLE_KEY: "service-role",
    WHATSAPP_PHONE_NUMBER_ID: "phone-number-id",
    WHATSAPP_ACCESS_TOKEN: "whatsapp-secret",
    WHATSAPP_TEMPLATE_NAME: "new_order_alert",
    WHATSAPP_TEMPLATE_LANGUAGE: "en_US",
    WHATSAPP_GRAPH_API_VERSION: "v99.0",
  });
  return () => environmentKeys.forEach((key) => {
    if (previous[key] === undefined) delete process.env[key];
    else process.env[key] = previous[key];
  });
}

function response(body, status = 200) {
  const text = JSON.stringify(body);
  return { ok: status >= 200 && status < 300, status, text: async () => text, json: async () => body };
}

test("sends one admin alert for an owned order and prevents duplicate sends", async () => {
  const restoreEnvironment = configureEnvironment();
  const originalFetch = globalThis.fetch;
  let notificationStatus = "pending";
  let whatsappCalls = 0;
  let templateRequest;
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    if (url.pathname === "/auth/v1/user") return response({ id: "buyer-id" });
    if (url.pathname === "/rest/v1/orders" && options.method === "PATCH") {
      const body = JSON.parse(options.body);
      if (body.whatsapp_notification_status === "sending") {
        if (!["pending", "failed"].includes(notificationStatus)) return response([]);
        notificationStatus = "sending";
        return response([{ id: 12 }]);
      }
      notificationStatus = body.whatsapp_notification_status;
      return response(null);
    }
    if (url.pathname === "/rest/v1/orders") {
      return response([{
        id: 12,
        order_number: "ORD-12",
        user_id: "buyer-id",
        status: "Payment Submitted",
        total: 2500,
        created_at: new Date().toISOString(),
        payment_reference: "UPI123",
        whatsapp_notification_status: notificationStatus,
      }]);
    }
    if (url.pathname === "/rest/v1/profiles") return response([{ name: "Test buyer" }]);
    if (url.pathname === "/rest/v1/store_notification_settings") return response([{ whatsapp_enabled: true, whatsapp_admin_phone: "919876543210" }]);
    if (url.pathname === "/rest/v1/order_items") return response([{ name: "Headphones", quantity: 2 }]);
    if (url.hostname === "graph.facebook.com") {
      whatsappCalls += 1;
      templateRequest = JSON.parse(options.body);
      return response({ messages: [{ id: "wamid.test" }] });
    }
    throw new Error(`Unexpected request: ${url}`);
  };

  try {
    const request = {
      httpMethod: "POST",
      headers: { authorization: "Bearer user-token" },
      body: JSON.stringify({ orderId: 12 }),
    };
    const first = await orderNotification(request);
    assert.equal(first.statusCode, 200);
    assert.equal(JSON.parse(first.body).sent, true);
    assert.equal(notificationStatus, "sent");
    assert.equal(whatsappCalls, 1);
    assert.equal(templateRequest.template.components[0].parameters[1].text, "Test buyer");

    const second = await orderNotification(request);
    assert.equal(second.statusCode, 200);
    assert.equal(JSON.parse(second.body).alreadySent, true);
    assert.equal(whatsappCalls, 1);
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnvironment();
  }
});

test("does not send an alert when WhatsApp notifications are disabled in admin settings", async () => {
  const restoreEnvironment = configureEnvironment();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    if (url.pathname === "/auth/v1/user") return response({ id: "buyer-id" });
    if (url.pathname === "/rest/v1/orders") return response([{
      id: 12,
      order_number: "ORD-12",
      user_id: "buyer-id",
      status: "Payment Submitted",
      created_at: new Date().toISOString(),
      whatsapp_notification_status: "pending",
    }]);
    if (url.pathname === "/rest/v1/store_notification_settings") return response([{ whatsapp_enabled: false, whatsapp_admin_phone: null }]);
    throw new Error(`Unexpected request: ${url}`);
  };

  try {
    const result = await orderNotification({
      httpMethod: "POST",
      headers: { authorization: "Bearer user-token" },
      body: JSON.stringify({ orderId: 12 }),
    });
    assert.equal(result.statusCode, 200);
    assert.equal(JSON.parse(result.body).disabled, true);
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnvironment();
  }
});

test("rejects a request without a valid Supabase session", async () => {
  const restoreEnvironment = configureEnvironment();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    if (String(input).endsWith("/auth/v1/user")) return response({ message: "Invalid token" }, 401);
    throw new Error("The function should not access the order or WhatsApp API.");
  };

  try {
    const result = await orderNotification({
      httpMethod: "POST",
      headers: { authorization: "Bearer expired-token" },
      body: JSON.stringify({ orderId: 12 }),
    });
    assert.equal(result.statusCode, 401);
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnvironment();
  }
});
