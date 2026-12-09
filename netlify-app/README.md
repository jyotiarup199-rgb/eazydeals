# FindmyGears storefront

This folder is a Vite/React migration of the existing Java JSP application. The original project remains unchanged.

## Included features

- Database-backed products and categories
- Modern responsive catalog and category pages
- Routed product-detail pages, category and brand collections, deals, and URL-based search
- FindmyGears logo and routed Terms & Conditions and Privacy Policy pages
- Supabase Google and email/password authentication
- Password reset
- Persistent cart for signed-in users
- Persistent wishlist
- Product ratings and reviews from signed-in customers
- Profile and delivery information
- UPI checkout with manual transaction-reference verification
- Admin payment verification with verifier and timestamp audit
- Printable order bills from the admin order view
- User order history
- Admin product, category, brand, order, and user management
- Admin-managed brand logos shared by the homepage and scrolling logo strip
- Admin-managed image-only homepage banners with active status, display order, and click destination
- Editable product specifications and inline price, stock, and discount controls
- Admin order-status updates
- Admin overview analytics for verified revenue, orders, average order value, top sellers, and inventory valuation
- Admin store settings for branding, contact details, UPI, shipping, tax, and WhatsApp alerts
- Dedicated admin sign-in with role verification and Turnstile-protected email authentication
- Optional Meta WhatsApp Cloud API alerts to the store admin when an order is submitted

## Setup

1. Create a Supabase project.
2. Run `supabase/schema.sql` in the Supabase SQL editor.
   - If the project already has the storefront schema, run the applicable SQL files in `supabase/migrations/`, including `20261203_add_payment_verification_audit.sql`, `20261208_add_whatsapp_notification_tracking.sql`, `20261209_add_brand_management.sql`, `20261210_add_homepage_banner_management.sql`, `20261211_make_homepage_banners_image_only.sql`, and `20261212_admin_store_settings_and_secure_checkout.sql`.
3. Enable Email authentication in Supabase Authentication settings.
4. Configure Google under Supabase Authentication → Providers → Google. Add your Google OAuth client ID/secret. In URL Configuration, allow `http://127.0.0.1:5173/account` for local work and your deployed `https://your-site.netlify.app/account` URL.
5. Copy `.env.example` to `.env.local` and add your Supabase URL and anon key.
6. Set `VITE_UPI_ID` to the merchant's VPA.
7. Set `VITE_STORE_NAME` to `FindmyGears` (used in the UPI payment intent).
8. Configure Cloudflare Turnstile (see Security below). Set its public site key as `VITE_TURNSTILE_SITE_KEY`; configure the secret only in Supabase Auth.
9. Run:

   ```bash
   npm install
   npm run dev
   ```

## Brand logos

The Brands tab in the admin panel manages the logos used in the homepage brand collection and the scrolling strip. The brand migration creates the public `brand-logos` Supabase Storage bucket with admin-only upload and delete access. You can upload PNG, JPG, or WebP files up to 3 MB, or use an existing public image URL/path. The migration seeds the five supplied brand logos so the current strip remains populated.

## Homepage banners

The Banners tab manages the full-width, image-only homepage carousel. Add or edit an image URL/path, choose its in-site click destination from the dropdown, and manage visibility and display order. Images display without cropping; use wide banner artwork. The migration seeds the existing three hero slides.

## Admin WhatsApp order alerts

The optional Meta WhatsApp Cloud API integration sends a new-order alert to the store admin after the order and its line items have been saved. A WhatsApp failure does not roll back checkout; the customer sees that the order was saved but the alert failed, and admins can retry pending or failed alerts in the Orders tab.

1. Create/configure a Meta WhatsApp Cloud API app and an approved message template with five body parameters, in this order: order number, customer name, total amount, item summary, and payment reference. For example: `New order {{1}} from {{2}}. Total {{3}}. Items: {{4}}. Payment reference: {{5}}.`
2. Apply `supabase/migrations/20261208_add_whatsapp_notification_tracking.sql` to an existing database.
3. Configure these as **server-side Netlify environment variables** (never prefix secrets with `VITE_`):
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `WHATSAPP_PHONE_NUMBER_ID`
   - `WHATSAPP_ACCESS_TOKEN`
   - `WHATSAPP_TEMPLATE_NAME`
   - `WHATSAPP_TEMPLATE_LANGUAGE` (must match the approved template, e.g. `en_US`)
   - `WHATSAPP_GRAPH_API_VERSION` (a supported Meta Graph API version, e.g. `vXX.0`)
4. In Admin → Settings, enable WhatsApp alerts and enter the admin recipient number with country code. The recipient is stored in an admin-only table; it is not a Netlify variable or public setting.
5. For local testing, use Netlify Dev (`npx netlify-cli dev`) so the `/.netlify/functions/order-notification` function is available. Plain `npm run dev` runs only Vite and does not serve Netlify Functions.

This sends alerts to the **store admin only**; it does not message customers. The function verifies the user/order, uses a server-side service key, and prevents duplicate sends for the same order. Keep the WhatsApp token and Supabase service-role key private.

## Deploy to Netlify

1. Push this repository to GitHub.
2. Create a Netlify site.
3. Set the base directory to `netlify-app`.
4. Set the build command to `npm run build`.
5. Set the publish directory to `dist`.
6. Add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_UPI_ID`, `VITE_STORE_NAME`, and `VITE_TURNSTILE_SITE_KEY` as Netlify environment variables.

The public policy pages are available at `/terms-and-conditions` and `/privacy-policy`. Review the wording and add the store's official support contact and any business-specific delivery, return, and refund details before launch.

## Security and payment behavior

- The application uses Supabase Auth and Row Level Security.
- Passwords are managed by Supabase.
- UPI is a manual payment flow. A customer transaction/reference ID is stored for merchant review, but no payment is confirmed automatically.
- Admins must confirm the payment in their bank or UPI dashboard before using **Verify payment**; the button records who verified it and when, but does not contact a payment provider.
- Checkout submits product IDs and quantities to a database function. Supabase locks and verifies current product prices and stock, applies saved shipping/tax rules, decrements stock atomically, and stores the resulting breakdown. Cancelling an order restores its stock.
- Admin bills show the stored subtotal, shipping, tax, and total. Configure tax only after confirming the applicable rate and registration requirements for the business.
- Do not import the original SQL dump as it contains sample users and plain-text passwords.

## Admin panel

The admin panel is at `/admin`; the dedicated admin sign-in is `/admin/login`. Admin sign-in requires email/password, Cloudflare Turnstile, and an existing `profiles.is_admin` role. It signs out accounts that do not have that role. The app does not expose a self-promotion query. A trusted project owner must grant the first admin role in the Supabase SQL editor, using the account UUID from Supabase Auth:

```sql
update public.profiles
set is_admin = true
where id = 'YOUR_AUTH_USER_UUID';
```

The database trigger prevents users from granting admin access to themselves through the app. Admin users can open the Admin panel from their account page and update the store profile, logo, support contacts, UPI details, shipping and tax rules, and WhatsApp recipient settings from the Settings tab.

## CAPTCHA setup

1. Create a Cloudflare Turnstile widget and allow the local and deployed hostnames.
2. Set its site key in `VITE_TURNSTILE_SITE_KEY` in local/deployment build environments.
3. In Supabase Authentication → Bot and Abuse Protection, enable CAPTCHA and select Cloudflare Turnstile; enter the widget's secret key in Supabase. Never place the secret in Vite variables, source control, or admin settings.
4. Email sign-in, sign-up, and password reset fail closed until the widget and Supabase CAPTCHA setting are configured. Google OAuth, checkout, and product reviews are not protected by Turnstile.

## Product CSV import

Use the downloadable template in the admin Products tab. Required columns: `name`, `price`, `stock`, and `category`. Optional columns: `description`, `discount`, and `image`. The `image` field can be an absolute image URL or a filename under `public/images`. Uploading CSVs creates missing categories and imports rows into Supabase.
