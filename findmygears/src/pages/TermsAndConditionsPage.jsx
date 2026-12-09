import React from "react";
import { LegalPage } from "../components/Storefront.jsx";

export function TermsAndConditionsPage() {
  return (
    <LegalPage
      eyebrow="STORE POLICIES"
      title="Terms & Conditions"
      intro="These terms explain the basic rules for browsing and ordering from FindmyGears. Please review them before placing an order."
      sections={[
        {
          title: "Using the store",
          content: [
            "By using this website, you agree to use it lawfully and provide accurate information when creating an account or placing an order. Keep your sign-in details secure and tell us if you believe your account has been used without permission.",
          ],
        },
        {
          title: "Products, prices, and availability",
          content: [
            "We work to keep product descriptions, specifications, images, prices, discounts, and stock information current. Product appearance may vary by display, and availability can change before an order is accepted.",
            "The amount shown at checkout is the amount submitted with your order. Any applicable taxes, delivery charges, or other fees should be shown before you place the order.",
          ],
        },
        {
          title: "Orders and payment",
          content: [
            "Submitting an order is a request to purchase the listed items; an order may need review for stock, pricing, or payment-reference accuracy. If an order cannot be fulfilled after payment has been received, the store will contact you about the next steps.",
            "Where UPI payment is offered, the payment reference you submit is used for manual review. An order is not marked as paid until the store verifies the payment. Do not share your UPI PIN, password, or one-time passcode with anyone.",
          ],
        },
        {
          title: "Delivery, cancellation, and returns",
          content: [
            "Provide a complete and accurate delivery address. Delivery estimates are approximate and may change because of stock, courier, or other circumstances outside the store’s control.",
            "Cancellation, return, replacement, and refund requests are handled under the policy applicable to the item and order, together with applicable consumer-protection requirements. Contact the store through its customer-support channel before sending an item back.",
          ],
        },
        {
          title: "Reviews and account activity",
          content: [
            "Reviews should be based on genuine experience and must not contain unlawful, misleading, abusive, or private information. The store may moderate or remove content that violates these terms.",
            "Do not attempt to disrupt the website, access another person’s account, submit fraudulent orders, or misuse store content or services.",
          ],
        },
        {
          title: "Changes and questions",
          content: [
            "These terms may be updated as the store or its services change. The latest version will be published on this page. For questions about an order or these terms, contact the FindmyGears store operator through the customer-support channel used for your order.",
          ],
        },
      ]}
    />
  );
}
