import { defaultStoreSettings } from "../lib/storeUtils.js";
import { supabase } from "../supabase";
import React, { useState } from "react";
import { Link } from "react-router-dom";

export function AdminAccessPage({ session, storeSettings }) {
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
        <h1>Store dashboard</h1>
        {!session ? (
          <>
            <p>Sign in with an authorized admin or staff account to access store tools.</p>
            <Link className="primary-button" to="/admin/login">Team sign in</Link>
          </>
        ) : (
          <>
            <p>This account is not authorized to access store tools. Contact the project owner if you need access.</p>
            {message && <p className="form-error" role="alert">{message}</p>}
            <div className="admin-access-actions"><Link className="secondary-button" to="/account">Back to account</Link><button className="primary-button" type="button" onClick={signOut}>Sign out</button></div>
          </>
        )}
      </div>
    </main>
  );
}
