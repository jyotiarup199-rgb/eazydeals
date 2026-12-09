import { supabase } from "../supabase";
import React, { useState } from "react";
import { Link } from "react-router-dom";

export function AccountPage({ session, profile, setProfile }) {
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
        <aside><span className="eyebrow">My account</span><h1>{profile?.name || session.user.email}</h1><Link to="/orders">My orders</Link><Link to="/wishlist">Wishlist</Link><button onClick={logout}>Sign out</button>{(profile?.is_admin || profile?.role === "admin" || profile?.role === "staff") && <Link to="/admin">Store dashboard</Link>}</aside>
        <form onSubmit={save}>
          <fieldset><legend>Personal information</legend><div className="field-row"><label>Name<input value={form.name} onChange={(event) => change("name", event.target.value)} /></label><label>Phone<input value={form.phone} onChange={(event) => change("phone", event.target.value)} /></label><label>Gender<select value={form.gender} onChange={(event) => change("gender", event.target.value)}><option value="">Select</option><option>Female</option><option>Male</option><option>Other</option></select></label></div></fieldset>
          <fieldset><legend>Delivery address</legend><label>Address<textarea value={form.address} onChange={(event) => change("address", event.target.value)} /></label><div className="field-row"><label>City<input value={form.city} onChange={(event) => change("city", event.target.value)} /></label><label>State<input value={form.state} onChange={(event) => change("state", event.target.value)} /></label><label>PIN code<input value={form.pincode} onChange={(event) => change("pincode", event.target.value)} /></label></div></fieldset>
          {message && <p className="form-success">{message}</p>}<button className="primary-button" type="submit" disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>
        </form>
      </div>
    </main>
  );
}
