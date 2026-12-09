import { defaultStoreSettings, turnstileSiteKey } from "../lib/storeUtils.js";
import { supabase } from "../supabase";
import { Turnstile } from "@marsidev/react-turnstile";
import React, { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";

export function AuthForm({ session, purchasePending, returnTo, adminMode = false, storeSettings }) {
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
          const { data: profileData, error: profileError } = await supabase.from("profiles").select("role,is_admin").eq("id", data.user.id).maybeSingle();
          const hasStoreAccess = profileData?.role === "admin" || profileData?.role === "staff" || profileData?.is_admin;
          if (profileError || !hasStoreAccess) {
            const { error: signOutError } = await supabase.auth.signOut();
            if (signOutError) throw new Error(`This account is not authorized, and sign-out failed: ${signOutError.message}`);
            if (profileError) throw new Error(`Could not verify store access: ${profileError.message}`);
            throw new Error("This account does not have store access.");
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
      <section className="auth-art"><div><img className="auth-brand-logo" src={storeSettings.logo_url || defaultStoreSettings.logo_url} alt={storeSettings.store_name || defaultStoreSettings.store_name} /><h1>{adminMode ? "Secure store team access." : "Shop beautifully. Live simply."}</h1></div></section>
      <section className="auth-form">
        <div>
          <span className="eyebrow">{adminMode ? "STORE TEAM ACCESS" : mode === "reset" ? "Account recovery" : "Welcome"}</span>
          <h1>{adminMode ? "Team sign in" : mode === "reset" ? "Reset password" : mode === "register" ? "Create your account" : "Sign in"}</h1>
          <form onSubmit={submit}>
            <label>Email address<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required placeholder="you@example.com" /></label>
            {mode !== "reset" && <label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength="6" placeholder="Minimum 6 characters" /></label>}
            {turnstileSiteKey ? <Turnstile key={captchaNonce} siteKey={turnstileSiteKey} onSuccess={setCaptchaToken} onExpire={() => setCaptchaToken("")} onError={() => { setCaptchaToken(""); setError("Cloudflare Turnstile could not load. Refresh the page and try again."); }} /> : <p className="form-error" role="alert">Security verification is not configured. Email authentication is unavailable.</p>}
            {error && <p className="form-error">{error}</p>}
            {message && <p className="form-success">{message}</p>}
            <button className="primary-button" type="submit" disabled={busy || !turnstileSiteKey || !captchaToken}>{busy ? "Please wait…" : mode === "reset" ? "Send reset link" : mode === "register" ? "Create account" : adminMode ? "Sign in to dashboard" : "Sign in"}</button>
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
