import { brandLogoSource, cleanProductModel, currency, defaultStoreSettings } from "../lib/storeUtils.js";
import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

export function LegalPage({ eyebrow, title, intro, sections }) {
  return (
    <main className="page legal-page">
      <header className="legal-heading">
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p>{intro}</p>
        <small>Last updated: December 8, 2026</small>
      </header>
      <div className="legal-sections">
        {sections.map((section) => (
          <section key={section.title}>
            <h2>{section.title}</h2>
            {section.content.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          </section>
        ))}
      </div>
    </main>
  );
}

export function Footer({ storeSettings }) {
  return (
    <footer className="store-footer">
      <Link className="logo" to="/" aria-label={`${storeSettings.store_name || defaultStoreSettings.store_name} home`}><img src={storeSettings.logo_url || defaultStoreSettings.logo_url} alt={storeSettings.store_name || defaultStoreSettings.store_name} /></Link>
      <p>Modern shopping, thoughtfully simple.</p>
      {(storeSettings.support_email || storeSettings.support_phone) && <p className="store-footer-contact">{storeSettings.support_email && <a href={`mailto:${storeSettings.support_email}`}>{storeSettings.support_email}</a>}{storeSettings.support_email && storeSettings.support_phone && " · "}{storeSettings.support_phone && <a href={`tel:${storeSettings.support_phone}`}>{storeSettings.support_phone}</a>}</p>}
      <nav aria-label="Store links"><Link to="/">Shop</Link><Link to="/account">Account</Link><Link to="/orders">Orders</Link><Link to="/terms-and-conditions">Terms &amp; Conditions</Link><Link to="/privacy-policy">Privacy Policy</Link></nav>
    </footer>
  );
}

export function Header({ query, setQuery, session, categories, cartCount, wishlistCount, storeSettings }) {
  const navigate = useNavigate();
  const shortCategoryNames = {
    "General Merchandise & Others": "General",
    "Computer, IT & Peripherals": "Computers",
    "Outdoor, Sports, Fitness & Cycles": "Sports & Outdoor",
    "Mobile, Tablets & Wearables": "Mobile & Wearables",
    "Printers, Scanners & Office Supplies": "Printers & Office",
    "Camera, Photography & Optics": "Cameras",
    "Audio & Musical Instruments": "Audio",
    "Power Backup, Solar & Electricals": "Power & Solar",
    "Home, Kitchen & Appliances": "Home & Appliances",
    "CCTV, Biometrics & Security": "Security",
    "Power Tools, Hardware & Machinery": "Tools & Hardware",
    "Networking & Telecom": "Networking",
    "TV & Home Entertainment": "TV & Entertainment",
    "Automotive & GPS": "Auto & GPS",
  };
  function submitSearch(event) {
    event.preventDefault();
    const term = query.trim();
    if (term) navigate(`/search?q=${encodeURIComponent(term)}`);
    else navigate("/search");
  }
  return (
    <>
      <header className="header">
        <Link className="logo" to="/" aria-label={`${storeSettings.store_name || defaultStoreSettings.store_name} home`}><img src={storeSettings.logo_url || defaultStoreSettings.logo_url} alt={storeSettings.store_name || defaultStoreSettings.store_name} /></Link>
        <form className="search" role="search" onSubmit={submitSearch}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
          <input aria-label="Search products" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search phones, laptops, appliances…" />
          <button type="submit" aria-label="Submit search">Search</button>
        </form>
        <nav className="header-actions">
          <Link to="/wishlist" aria-label="Wishlist">
            <svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z"/></svg>
            <span>Wishlist</span>{wishlistCount > 0 && <b>{wishlistCount}</b>}
          </Link>
          <Link to="/cart" aria-label="Cart">
            <svg viewBox="0 0 24 24"><circle cx="9" cy="20" r="1"/><circle cx="20" cy="20" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h7.72a2 2 0 0 0 2-1.61L21 6H6"/></svg>
            <span>Cart</span>{cartCount > 0 && <b>{cartCount}</b>}
          </Link>
          <Link className="account-link" to={session ? "/account" : "/login"}>
            <svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>
            <span>{session ? "Account" : "Login"}</span>
          </Link>
        </nav>
      </header>
      <nav className="category-nav" aria-label="Shop categories">
        <Link className="all-categories" to="/categories">☰ <span>All categories</span></Link>
        {categories.map((category) => <Link key={category.id} title={category.name} aria-label={`Shop ${category.name}`} to={`/category/${encodeURIComponent(category.name)}`}>{shortCategoryNames[category.name] || category.name}</Link>)}
        <Link className="nav-deals" to="/deals">Today’s deals</Link>
      </nav>
    </>
  );
}

export function BrandMarquee({ brands }) {
  return (
    <section className="brand-marquee" aria-label="Featured brands">
      <div className="brand-marquee-track">
        {[false, true].map((duplicate) => (
          <div className="brand-marquee-group" aria-hidden={duplicate} key={String(duplicate)}>
            {brands.map((brand) => (
              <Link
                className="brand-marquee-item"
                to={`/brand/${encodeURIComponent(brand.name)}`}
                aria-label={`Shop ${brand.name}`}
                tabIndex={duplicate ? -1 : undefined}
                key={`${brand.name}-${duplicate}`}
              >
                <img src={brandLogoSource(brand.logo_url)} alt={duplicate ? "" : brand.name} />
              </Link>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

export function CarouselRail({ children, title, label, className = "" }) {
  return (
    <section className={`carousel-section ${className}`} aria-label={label}>
      <div className="carousel-track" aria-label={title}>{children}</div>
    </section>
  );
}

export function ProductCarousel({ eyebrow, title, products, addToCart, wishlist, toggleWishlist, variant = "" }) {
  return (
    <section className={`catalog-section carousel-products ${variant}`}>
      <div className="section-heading"><div>{eyebrow && <span>{eyebrow}</span>}<h2>{title}</h2></div></div>
      <CarouselRail title={title} label={title}>
        {products.map((product) => <div className="carousel-product" key={product.id}><ProductCard product={product} addToCart={addToCart} saved={wishlist.includes(product.id)} toggleWishlist={toggleWishlist} /></div>)}
      </CarouselRail>
    </section>
  );
}

export function ProductListing({ products, categories = [], searchValue, onSearchChange, allowCategoryFilter = false, addToCart, wishlist, toggleWishlist, emptyTitle, emptyDescription }) {
  const [minimumPrice, setMinimumPrice] = useState("");
  const [maximumPrice, setMaximumPrice] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [availability, setAvailability] = useState("all");
  const [specificationKey, setSpecificationKey] = useState("");
  const [specificationValue, setSpecificationValue] = useState("");
  const [sortOrder, setSortOrder] = useState("relevance");
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const specificationOptions = products.flatMap((product) =>
    product.specifications && typeof product.specifications === "object" && !Array.isArray(product.specifications)
      ? Object.entries(product.specifications)
        .map(([key, value]) => ({
          key,
          value: key.trim().toLowerCase() === "model" ? cleanProductModel(value) : String(value),
        }))
        .filter(({ value }) => value.trim())
      : [],
  );
  const specificationKeys = [...new Set(specificationOptions.map((option) => option.key))].sort();
  const specificationValues = [...new Set(specificationOptions.filter((option) => option.key === specificationKey).map((option) => option.value))].sort();

  const filteredProducts = products.filter((product) => {
    const price = Number(product.price);
    if (minimumPrice !== "" && price < Number(minimumPrice)) return false;
    if (maximumPrice !== "" && price > Number(maximumPrice)) return false;
    if (allowCategoryFilter && categoryFilter && product.category !== categoryFilter) return false;
    if (availability === "in_stock" && Number(product.stock) <= 0) return false;
    if (availability === "out_of_stock" && Number(product.stock) > 0) return false;
    if (specificationKey && specificationValue) {
      const value = specificationKey.trim().toLowerCase() === "model"
        ? cleanProductModel(product.specifications?.[specificationKey])
        : String(product.specifications?.[specificationKey] ?? "");
      if (value !== specificationValue) return false;
    }
    return true;
  });
  const sortedProducts = [...filteredProducts];
  if (sortOrder === "price_ascending") sortedProducts.sort((left, right) => Number(left.price) - Number(right.price));
  if (sortOrder === "price_descending") sortedProducts.sort((left, right) => Number(right.price) - Number(left.price));
  if (sortOrder === "newest") sortedProducts.sort((left, right) => new Date(right.created_at || 0) - new Date(left.created_at || 0));
  const pageCount = Math.ceil(sortedProducts.length / pageSize);
  const currentPage = Math.min(page, Math.max(1, pageCount));
  const pageProducts = sortedProducts.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  useEffect(() => {
    setPage(1);
  }, [searchValue, minimumPrice, maximumPrice, categoryFilter, availability, specificationKey, specificationValue, sortOrder]);

  function changeSpecificationKey(value) {
    setSpecificationKey(value);
    setSpecificationValue("");
  }

  return (
    <>
      <div className="catalog-toolbar" aria-label="Filter and sort products">
        {onSearchChange && <label className="catalog-filter catalog-search-filter"><span>Search products</span><input type="search" value={searchValue} onChange={(event) => onSearchChange(event.target.value)} placeholder="Search by name, brand, or detail…" /></label>}
        {allowCategoryFilter && <label className="catalog-filter"><span>Category</span><select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}><option value="">All categories</option>{categories.map((category) => <option key={category.id} value={category.name}>{category.name}</option>)}</select></label>}
        <label className="catalog-filter catalog-price-filter"><span>Min price (₹)</span><input inputMode="decimal" type="number" min="0" value={minimumPrice} onChange={(event) => setMinimumPrice(event.target.value)} placeholder="No minimum" /></label>
        <label className="catalog-filter catalog-price-filter"><span>Max price (₹)</span><input inputMode="decimal" type="number" min="0" value={maximumPrice} onChange={(event) => setMaximumPrice(event.target.value)} placeholder="No maximum" /></label>
        <label className="catalog-filter"><span>Availability</span><select value={availability} onChange={(event) => setAvailability(event.target.value)}><option value="all">All products</option><option value="in_stock">In stock</option><option value="out_of_stock">Out of stock</option></select></label>
        {specificationKeys.length > 0 && <>
          <label className="catalog-filter"><span>Specification</span><select value={specificationKey} onChange={(event) => changeSpecificationKey(event.target.value)}><option value="">Any specification</option>{specificationKeys.map((key) => <option key={key} value={key}>{key}</option>)}</select></label>
          {specificationKey && <label className="catalog-filter"><span>{specificationKey}</span><select value={specificationValue} onChange={(event) => setSpecificationValue(event.target.value)}><option value="">Any value</option>{specificationValues.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>}
        </>}
        <label className="catalog-filter catalog-sort-filter"><span>Sort by</span><select value={sortOrder} onChange={(event) => setSortOrder(event.target.value)}><option value="relevance">Relevance</option><option value="newest">Newest</option><option value="price_ascending">Price: low to high</option><option value="price_descending">Price: high to low</option></select></label>
      </div>
      <div className="catalog-results-summary"><span>{sortedProducts.length} {sortedProducts.length === 1 ? "product" : "products"} found</span>{(minimumPrice || maximumPrice || categoryFilter || availability !== "all" || specificationValue) && <button type="button" onClick={() => { setMinimumPrice(""); setMaximumPrice(""); setCategoryFilter(""); setAvailability("all"); setSpecificationKey(""); setSpecificationValue(""); }}>Clear filters</button>}</div>
      {pageProducts.length ? <div className="product-grid">{pageProducts.map((product) => <ProductCard key={product.id} product={product} addToCart={addToCart} saved={wishlist.includes(product.id)} toggleWishlist={toggleWishlist} />)}</div> :
        <div className="empty-state"><h2>{emptyTitle}</h2><p>{emptyDescription}</p></div>}
      {pageCount > 1 && <nav className="catalog-pagination" aria-label="Product pages">
        <button type="button" onClick={() => setPage(currentPage - 1)} disabled={currentPage === 1}>Previous</button>
        <span>Page {currentPage} of {pageCount}</span>
        <button type="button" onClick={() => setPage(currentPage + 1)} disabled={currentPage === pageCount}>Next</button>
      </nav>}
    </>
  );
}

export function ProductCard({ product, addToCart, saved, toggleWishlist }) {
  const discount = Number(product.discount || 0);
  const original = discount ? Math.round(Number(product.price) * 100 / (100 - discount)) : null;
  return (
    <article className="product-card">
      <div className="product-media">
        {discount > 0 && <span className="discount">-{discount}%</span>}
        <button className={`heart ${saved ? "saved" : ""}`} onClick={() => toggleWishlist(product.id)} aria-label="Toggle wishlist">♥</button>
        <Link className="product-open product-image-open" to={`/product/${product.id}`} aria-label={`View ${product.name}`}>
          <Image product={product} />
        </Link>
      </div>
      <div className="product-info">
        <span className="product-category">{product.category}</span>
        <h3><Link className="product-open product-title-open" to={`/product/${product.id}`}>{product.name}</Link></h3>
        <div className="price-row"><strong>{currency(product.price)}</strong>{original && <del>{currency(original)}</del>}</div>
        <button className="add-button" onClick={() => addToCart(product)} disabled={Number(product.stock) === 0}>{Number(product.stock) === 0 ? "Out of stock" : "Add to cart"}</button>
      </div>
    </article>
  );
}

export function Image({ product, imageOverride }) {
  const [failed, setFailed] = useState(false);
  const artwork = {
    "phone1.jpeg": "/images/phone.jpg",
    "fridge1.jpeg": "/images/appliances.jpg",
    "tv1.jpeg": "/images/tv.jpg",
    "Samsung_Galaxy.jpg": "/images/phone.jpg",
    "asus_tuf.jpeg": "/images/laptop.jpg",
    "men_jacket.jpeg": "/images/jacket.jpg",
    "boat-airdopes.jpeg": "/images/earbuds.jpg",
    "mattress.jpeg": "/images/mattress.jpg",
  };
  const imagePath = imageOverride || product.image || "product.png";
  const imageUrl = artwork[imagePath] ||
    (/^https?:\/\//i.test(imagePath) ? imagePath : `/images/${imagePath}`);
  useEffect(() => setFailed(false), [imageUrl]);
  if (failed) return <div className="image-fallback" aria-hidden="true" />;
  return <img src={imageUrl} alt={product.name} onError={() => setFailed(true)} />;
}

export function SignInPrompt({ product, onClose, onSignIn }) {
  useEffect(() => {
    function closeOnEscape(event) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, []);

  return (
    <div className="signin-prompt-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="signin-prompt" role="dialog" aria-modal="true" aria-labelledby="signin-prompt-title">
        <button className="signin-prompt-close" onClick={onClose} aria-label="Close sign-in prompt">×</button>
        <span className="signin-prompt-icon">↗</span>
        <span className="eyebrow">ONE QUICK STEP</span>
        <h2 id="signin-prompt-title">Sign in to continue</h2>
        <p>Sign in or create an account to add <strong>{product.name}</strong> to your cart. We’ll keep your selection for you.</p>
        <div className="signin-prompt-product"><Image product={product} /><span>{product.name}</span><strong>{currency(product.price)}</strong></div>
        <button className="primary-button" onClick={onSignIn}>Sign in or create account</button>
        <button className="signin-prompt-cancel" onClick={onClose}>Continue browsing</button>
      </section>
    </div>
  );
}
