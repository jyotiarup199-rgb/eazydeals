# FindmyGears storefront

This folder is a Vite/React project.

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
- Editable product model and specifications, shown in the product list and details, with inline price, stock, and discount controls
- Product list multi-selection with confirmed bulk deletion and durable create/update/delete/stock activity history
- Admin order-status updates
- Admin overview analytics for verified revenue, orders, average order value, top sellers, and inventory valuation
- Admin store settings for branding, contact details, UPI, shipping, tax, and WhatsApp alerts
- Dedicated admin sign-in with role verification and Turnstile-protected email authentication
- Role-based Admin and Staff sign-in; staff can manage orders, products, and brands only
- Optional Meta WhatsApp Cloud API alerts to the store admin when an order is submitted

## Setup

1. Create a Supabase project.
2. Run `supabase/schema.sql` in the Supabase SQL editor.
   - If the project already has the storefront schema, run the applicable SQL files in `supabase/migrations/`, including `20261203_add_payment_verification_audit.sql`, `20261208_add_whatsapp_notification_tracking.sql`, `20261209_add_brand_management.sql`, `20261209_seed_stock_summary_categories.sql`, `20261210_add_homepage_banner_management.sql`, `20261211_make_homepage_banners_image_only.sql`, `20261212_admin_store_settings_and_secure_checkout.sql`, `20261213_add_staff_roles.sql`, `20261213_product_activity_history.sql`, `20261214_add_catalog_visibility.sql`, and `20261215_sync_product_category_renames.sql`. Run `20261209_import_products_models_stock.sql` separately only if you intend to import that workbook.
3. Enable Email authentication in Supabase Authentication settings.
4. Configure Google under Supabase Authentication → Providers → Google. Add your Google OAuth client ID/secret, and set the Google OAuth redirect URI to `https://<project-ref>.supabase.co/auth/v1/callback`. In Supabase Authentication → URL Configuration, add the exact app callback URL you use, such as `http://localhost:3000/account` or `http://127.0.0.1:5173/account`, and your deployed `https://your-site.netlify.app/account` URL. `localhost` and `127.0.0.1` are different redirect URLs; if the app callback is not allowlisted, Supabase can fall back to the configured Site URL.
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

The store dashboard is at `/admin`; team sign-in is `/admin/login`. Sign-in requires email/password, Cloudflare Turnstile, and an existing Supabase Auth account assigned the `admin` or `staff` role. The app signs out accounts without store access. Create individual accounts through Supabase Auth and have each person set their own password; never use shared or hard-coded credentials.

```sql
-- Grant full access to a trusted account
update public.profiles
set role = 'admin', is_admin = true
where id = 'YOUR_AUTH_USER_UUID';

-- Grant limited staff access
update public.profiles
set role = 'staff', is_admin = false
where id = 'YOUR_AUTH_USER_UUID';
```

The database trigger prevents users from changing their own role through the app. Admins can manage the full dashboard, including categories, banners, customers, and settings. Staff can access only Orders, Products, and Brands; database row-level security enforces these limits, including access to the brand-logo storage bucket. Staff product imports require categories to exist first; only admins can create or edit categories. Renaming a category also updates its products. Admins can activate or disable products and categories; disabled entries are hidden from the storefront, and checkout rejects disabled products.

The Products section supports selecting individual products or all currently visible (filtered) products for confirmed bulk deletion. Product history is stored in `product_activity_log`, restricted to Admin and Staff, and records database-level create, update, delete, and stock changes. The dashboard displays the latest 100 events; deleted-product events remain available in the log. Product names beginning with `FindmyGears` and a separator are normalized when the product history migration runs and on future writes.

## CAPTCHA setup

1. Create a Cloudflare Turnstile widget and allow the local and deployed hostnames.
2. Set its site key in `VITE_TURNSTILE_SITE_KEY` in local/deployment build environments.
3. In Supabase Authentication → Bot and Abuse Protection, enable CAPTCHA and select Cloudflare Turnstile; enter the widget's secret key in Supabase. Never place the secret in Vite variables, source control, or admin settings.
4. Email sign-in, sign-up, and password reset fail closed until the widget and Supabase CAPTCHA setting are configured. Google OAuth, checkout, and product reviews are not protected by Turnstile.

## Product CSV import

Use the downloadable template in the admin Products tab. Required columns: `name`, `price`, `stock`, and `category`. Optional columns: `description`, `discount`, and `image`. The `image` field can be an absolute image URL or a filename under `public/images`. The 14 stock-summary categories are seeded by `supabase/schema.sql` for new databases; apply `20261209_seed_stock_summary_categories.sql` to an existing database before importing. Uploading CSVs creates any other missing categories and imports rows into Supabase.

The one-time `supabase/migrations/20261209_import_products_models_stock.sql` script imports the attached consolidated stock workbook as 2,048 inactive products, with brand and model/remark quantities in specifications. It sets prices to ₹0, clamps negative quantities to zero, and floors the two fractional Tagari stock values to 2 while retaining the source 2.2 in its model detail. These products remain hidden and cannot be purchased until priced; the admin will not activate a zero-price product. Run the entire script in one Supabase SQL Editor execution. It inserts only products not already matching the imported name, category, brand, and model details.
