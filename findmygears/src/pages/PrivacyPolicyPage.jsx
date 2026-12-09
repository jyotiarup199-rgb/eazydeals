import React from "react";
import { LegalPage } from "../components/Storefront.jsx";

export function PrivacyPolicyPage() {
  return (
    <LegalPage
      eyebrow="YOUR INFORMATION"
      title="Privacy Policy"
      intro="This page describes the information FindmyGears uses to operate the storefront, accounts, and orders."
      sections={[
        {
          title: "Information we use",
          content: [
            "Depending on how you use the store, information may include your name, email address, phone number, delivery address, account details, cart and wishlist items, product reviews, order contents, and payment reference that you submit.",
            "The website also processes information needed to keep the service working, such as sign-in/session data and basic technical request information.",
          ],
        },
        {
          title: "How information is used",
          content: [
            "Information is used to manage accounts, prepare and deliver orders, review payment references, provide order support, maintain wishlists and reviews, protect the store, and improve its operation.",
          ],
        },
        {
          title: "Payments and service providers",
          content: [
            "UPI payments are completed through the payment application you choose. FindmyGears stores the order and payment reference you submit for manual review; it does not collect your UPI PIN or payment-app password.",
            "The store uses Supabase for account authentication and database services. Cloudflare Turnstile is used on email sign-in, registration, and password reset to help prevent automated abuse; Cloudflare may process browser and technical request information for that purpose. If admin WhatsApp order alerts are enabled, a limited order summary may be sent through Meta’s WhatsApp service to the store administrator. Those alerts are not sent to customers.",
          ],
        },
        {
          title: "Storage, security, and retention",
          content: [
            "Account and order information is stored to provide the service and maintain order records. Information is retained for as long as needed for these purposes and applicable record-keeping requirements.",
            "Reasonable safeguards are used to protect information, but no internet service can guarantee absolute security. Use a strong password and sign out on shared devices.",
          ],
        },
        {
          title: "Your choices and requests",
          content: [
            "You can update profile information from your account. For questions or requests to access, correct, or delete information, contact the FindmyGears store operator through the customer-support channel used for your order. Some order records may need to be retained for operational or legal reasons.",
          ],
        },
        {
          title: "Policy updates",
          content: [
            "This policy may change as store features or legal requirements change. The current version and its update date will be shown on this page.",
          ],
        },
      ]}
    />
  );
}
