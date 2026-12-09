import React from "react";
import { AuthForm } from "../components/AuthForm.jsx";

export function LoginPage({ session, purchasePending, returnTo, storeSettings }) {
  return (
    <AuthForm
      session={session}
      purchasePending={purchasePending}
      returnTo={returnTo}
      storeSettings={storeSettings}
    />
  );
}
