import React from "react";
import { AuthForm } from "../components/AuthForm.jsx";

export function AdminLoginPage({ session, storeSettings }) {
  return <AuthForm session={session} adminMode storeSettings={storeSettings} />;
}
