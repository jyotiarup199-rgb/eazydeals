import { currency, sendOrderWhatsAppAlert } from "../lib/storeUtils.js";
import { supabase } from "../supabase";
import React, { useState } from "react";
import { Link } from "react-router-dom";

export function CheckoutPage({ cart, session, profile, storeSettings, storeSettingsLoading, storeSettingsError, whatsappAlertsEnabled, clearCart }) {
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
