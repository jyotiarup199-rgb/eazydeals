const jsonResponse = (statusCode, body) => ({
  statusCode,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

export default async (request) => {
  if (request.httpMethod !== "POST") {
    return jsonResponse(405, { error: "Method not allowed." });
  }

  const authorization = request.headers.authorization || request.headers.Authorization || "";
  const accessToken = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!accessToken) return jsonResponse(401, { error: "Sign in is required." });

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const whatsappAccessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const templateName = process.env.WHATSAPP_TEMPLATE_NAME;
  const templateLanguage = process.env.WHATSAPP_TEMPLATE_LANGUAGE;
  const graphApiVersion = process.env.WHATSAPP_GRAPH_API_VERSION;

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey ||
      !phoneNumberId || !whatsappAccessToken ||
      !templateName || !templateLanguage || !/^v\d+\.\d+$/.test(graphApiVersion || "")) {
    return jsonResponse(503, { error: "WhatsApp alerts are not fully configured in Netlify." });
  }

  let orderId;
  let whatsappAccepted = false;
  try {
    const body = JSON.parse(request.body || "{}");
    orderId = Number(body.orderId);
  } catch {
    return jsonResponse(400, { error: "Invalid request body." });
  }
  if (!Number.isSafeInteger(orderId) || orderId < 1) {
    return jsonResponse(400, { error: "A valid order ID is required." });
  }

  const restRequest = async (path, options = {}) => {
    const response = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
      ...options,
      headers: {
        apikey: serviceRoleKey,
        authorization: `Bearer ${serviceRoleKey}`,
        "content-type": "application/json",
        ...(options.headers || {}),
      },
    });
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!response.ok) throw new Error(`Order notification storage request failed (HTTP ${response.status}).`);
    return data;
  };

  try {
    const authResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: supabaseAnonKey, authorization: `Bearer ${accessToken}` },
    });
    if (!authResponse.ok) return jsonResponse(401, { error: "Your session is invalid or expired." });
    const user = await authResponse.json();

    const orderQuery = new URLSearchParams({
      id: `eq.${orderId}`,
      select: "id,order_number,user_id,status,total,created_at,payment_reference,whatsapp_notification_status",
      limit: "1",
    });
    const [order] = await restRequest(`orders?${orderQuery.toString()}`) || [];
    if (!order) return jsonResponse(404, { error: "Order not found." });

    const profileQuery = new URLSearchParams({ id: `eq.${user.id}`, select: "role,is_admin", limit: "1" });
    const [profile] = await restRequest(`profiles?${profileQuery.toString()}`) || [];
    const canManageOrders = profile?.is_admin === true || ["admin", "staff"].includes(profile?.role);
    if (order.user_id !== user.id && !canManageOrders) {
      return jsonResponse(403, { error: "You cannot send a notification for this order." });
    }

    if (!canManageOrders &&
        (order.status !== "Payment Submitted" ||
         Date.now() - new Date(order.created_at).getTime() > 15 * 60 * 1000)) {
      return jsonResponse(403, { error: "Order alerts can only be sent for newly placed orders." });
    }
    if (order.whatsapp_notification_status === "sent") {
      return jsonResponse(200, { sent: true, alreadySent: true });
    }
    if (order.whatsapp_notification_status === "sending") {
      return jsonResponse(409, { error: "A WhatsApp notification is already being sent." });
    }

    const notificationSettingsQuery = new URLSearchParams({
      id: "eq.1",
      select: "whatsapp_enabled,whatsapp_admin_phone",
      limit: "1",
    });
    const [notificationSettings] = await restRequest(`store_notification_settings?${notificationSettingsQuery.toString()}`) || [];
    if (!notificationSettings?.whatsapp_enabled) {
      return jsonResponse(200, { sent: false, disabled: true });
    }
    const adminPhone = String(notificationSettings.whatsapp_admin_phone || "").replace(/\D/g, "");
    if (adminPhone.length < 8 || adminPhone.length > 15) {
      return jsonResponse(503, { error: "The admin WhatsApp number in store settings is invalid." });
    }

    const claimQuery = new URLSearchParams({
      id: `eq.${orderId}`,
      whatsapp_notification_status: "in.(pending,failed)",
      select: "id",
    });
    const claimed = await restRequest(`orders?${claimQuery.toString()}`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ whatsapp_notification_status: "sending" }),
    });
    if (!claimed?.length) {
      return jsonResponse(409, { error: "This order alert has already been sent or is being processed." });
    }

    try {
      const itemsQuery = new URLSearchParams({
        order_id: `eq.${orderId}`,
        select: "name,quantity",
      });
      const profileQuery = new URLSearchParams({ id: `eq.${order.user_id}`, select: "name", limit: "1" });
      const [items, profiles] = await Promise.all([
        restRequest(`order_items?${itemsQuery.toString()}`),
        restRequest(`profiles?${profileQuery.toString()}`),
      ]);
      const itemSummary = (items || [])
        .map((item) => `${item.name} × ${item.quantity}`)
        .join(", ")
        .slice(0, 900) || "Order items";
      const customerName = profiles?.[0]?.name || "Customer";
      const templateParameters = [
        order.order_number,
        customerName,
        `₹${Number(order.total || 0).toLocaleString("en-IN")}`,
        itemSummary,
        order.payment_reference || "Not provided",
      ].map((text) => ({ type: "text", text: String(text).slice(0, 1024) }));

      const whatsappResponse = await fetch(
        `https://graph.facebook.com/${graphApiVersion}/${encodeURIComponent(phoneNumberId)}/messages`,
        {
          method: "POST",
          headers: {
            authorization: `Bearer ${whatsappAccessToken}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: adminPhone,
            type: "template",
            template: {
              name: templateName,
              language: { code: templateLanguage },
              components: [{
                type: "body",
                parameters: templateParameters,
              }],
            },
          }),
        },
      );
      if (!whatsappResponse.ok) {
        await whatsappResponse.text();
        throw new Error(`WhatsApp rejected the notification (HTTP ${whatsappResponse.status}). Check the approved template and WhatsApp configuration.`);
      }

      whatsappAccepted = true;
      const notifiedAt = new Date().toISOString();
      await restRequest(`orders?id=eq.${orderId}`, {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({
          whatsapp_notification_status: "sent",
          whatsapp_notified_at: notifiedAt,
        }),
      });
      return jsonResponse(200, { sent: true });
    } catch (error) {
      if (whatsappAccepted) {
        return jsonResponse(502, { error: "WhatsApp accepted the alert, but its delivery status could not be saved. Do not retry this order until you have checked WhatsApp." });
      }
      try {
        await restRequest(`orders?id=eq.${orderId}`, {
          method: "PATCH",
          headers: { Prefer: "return=minimal" },
          body: JSON.stringify({ whatsapp_notification_status: "failed" }),
        });
      } catch {
        return jsonResponse(502, { error: "WhatsApp delivery failed and the notification status could not be updated." });
      }
      return jsonResponse(502, { error: error.message || "WhatsApp notification failed." });
    }
  } catch (error) {
    return jsonResponse(500, { error: error.message || "Unable to process the order notification." });
  }
};
