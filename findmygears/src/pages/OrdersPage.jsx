import { Image } from "../components/Storefront.jsx";
import { currency } from "../lib/storeUtils.js";
import { supabase } from "../supabase";
import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";

export function OrdersPage({ session }) {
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
