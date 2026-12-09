import { BrandMarquee, CarouselRail, ProductCarousel } from "../components/Storefront.jsx";
import { defaultHeroSlides, publicImageSource } from "../lib/storeUtils.js";
import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";

export function HomePage({ products, categories, brands, banners, addToCart, wishlist, toggleWishlist, loading }) {
  const [heroSlide, setHeroSlide] = useState(0);
  const categoryArtwork = {
    Mobiles: "/images/phone.jpg",
    "Mobile, Tablets & Wearables": "/images/phone.jpg",
    Appliances: "/images/appliances.jpg",
    "Home, Kitchen & Appliances": "/images/appliances.jpg",
    Laptops: "/images/laptop.jpg",
    "Computer, IT & Peripherals": "/images/laptop.jpg",
    "Home & Furniture": "/images/home.jpg",
    "Clothes & Fashion": "/images/fashion.jpg",
    Electronics: "/images/electronics.jpg",
    "TV & Home Entertainment": "/images/tv.jpg",
    "Audio & Musical Instruments": "/images/earbuds.jpg",
    Books: "/images/books.jpg",
  };
  const categoryPath = (pattern, fallbackQuery) => {
    const category = categories.find((item) => pattern.test(item.name));
    return category ? `/category/${encodeURIComponent(category.name)}` : `/search?q=${encodeURIComponent(fallbackQuery)}`;
  };
  const fallbackSlides = defaultHeroSlides.map((slide, index) => index === 1
    ? { ...slide, target: categoryPath(/electronic|laptop|mobile/i, "electronics") }
    : index === 2 ? { ...slide, target: categoryPath(/home|furniture|appliance/i, "home") } : slide);
  const heroBanners = banners.filter((banner) => banner.placement !== "editorial");
  const heroSlides = heroBanners.length
    ? heroBanners.map((banner) => ({ id: banner.id, image: banner.image_url, target: banner.target_url }))
    : fallbackSlides;
  const discountedProducts = [...products].filter((product) => Number(product.discount) > 0).sort((a, b) => Number(b.discount) - Number(a.discount));
  const electronicsProducts = products.filter((product) => /mobile|phone|laptop|computer|electronics|tv|television|audio/i.test(`${product.category || ""} ${product.name}`));
  const homeProducts = products.filter((product) => /home|furniture|appliance|kitchen/i.test(`${product.category || ""} ${product.name}`));
  const newestProducts = [...products].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  useEffect(() => {
    setHeroSlide((current) => current % heroSlides.length);
  }, [heroSlides.length]);
  useEffect(() => {
    const timer = window.setInterval(() => setHeroSlide((current) => (current + 1) % heroSlides.length), 6500);
    return () => window.clearInterval(timer);
  }, [heroSlides.length]);

  return (
    <main className="home-page">
      <div className="home-content">
      <section className="hero-carousel" aria-label="Featured banners">
        <div className="hero-carousel-track" style={{ transform: `translateX(-${heroSlide * 100}%)` }}>
          {heroSlides.map((slide, index) => (
            <article className="hero-slide hero-image-slide" key={slide.id || `default-${index}`} aria-hidden={index !== heroSlide}>
              <Link className="hero-image-link" to={slide.target} aria-label={`Open featured banner ${index + 1}`} tabIndex={index === heroSlide ? undefined : -1}>
                <img src={slide.image} alt="" />
              </Link>
            </article>
          ))}
        </div>
      </section>
        {categories.length > 0 && <section className="catalog-section category-feature">
        <div className="section-heading"><div><h2>Shop by category</h2></div></div>
        <CarouselRail title="Shop by category" label="Shop categories" className="category-carousel category-marquee">
          {[false, true].map((duplicate) => (
            <div className="category-marquee-group" aria-hidden={duplicate} key={String(duplicate)}>
              {categories.map((category) => (
                <Link className="category-tile" to={`/category/${encodeURIComponent(category.name)}`} key={`${category.id || category.name}-${duplicate}`} tabIndex={duplicate ? -1 : undefined}>
                  <span><img src={publicImageSource(category.image) || categoryArtwork[category.name] || "/images/product.png"} alt="" onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = "/images/product.png"; }} /></span>
                  <strong>{category.name}</strong>
                </Link>
              ))}
            </div>
          ))}
        </CarouselRail>
        </section>}

        <section className="home-promo-banner">
          <Link to="/deals" aria-label="Shop sale offers">
            <img src="/images/scroll_img2.png" alt="Ready for amazing deals? Shop now." />
          </Link>
        </section>

        {loading ? <section className="catalog-section"><div className="section-heading"><div><h2>Popular picks</h2></div></div><div className="loading-grid">{[1,2,3,4].map((n) => <div className="skeleton" key={n}></div>)}</div></section> :
        products.length ? <>
          <ProductCarousel title="Popular picks" products={products} {...{ addToCart, wishlist, toggleWishlist }} />
          {discountedProducts.length > 0 && <ProductCarousel title="Deals worth a look" products={discountedProducts} {...{ addToCart, wishlist, toggleWishlist }} variant="deal" />}
          <section className="home-promo-banner">
            <Link to="/deals" aria-label="Shop amazing deals">
              <img src="/images/scroll_img1.png" alt="Big sale with up to 25% off. Shop now." />
            </Link>
          </section>
          {electronicsProducts.length > 0 && <ProductCarousel title="Explore electronics" products={electronicsProducts} {...{ addToCart, wishlist, toggleWishlist }} />}
          {homeProducts.length > 0 && <ProductCarousel title="Home favourites" products={homeProducts} {...{ addToCart, wishlist, toggleWishlist }} variant="soft" />}
          {newestProducts.length > 0 && <ProductCarousel title="Recently added" products={newestProducts} {...{ addToCart, wishlist, toggleWishlist }} />}
          {brands.length > 0 && <section className="catalog-section brand-showcase"><div className="section-heading"><div><h2>Discover leading brands</h2></div></div><BrandMarquee brands={brands} /></section>}
        </> : <section className="catalog-section" id="shop"><div className="empty-state"><h3>No products found</h3><p>Products will appear here once they are priced and activated in the admin panel.</p></div></section>}
      </div>
    </main>
  );
}
