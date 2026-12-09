import { Image, ProductCarousel } from "../components/Storefront.jsx";
import { cleanProductModel, currency } from "../lib/storeUtils.js";
import { supabase } from "../supabase";
import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

export function ProductPage({ products, addToCart, wishlist, toggleWishlist, session, loading }) {
  const { id } = useParams();
  const product = products.find((item) => String(item.id) === id);
  const [selectedImage, setSelectedImage] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);
  useEffect(() => setSelectedImage(0), [id]);
  useEffect(() => {
    if (!zoomOpen) return undefined;
    function closeOnEscape(event) {
      if (event.key === "Escape") setZoomOpen(false);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [zoomOpen]);
  if (loading) return <main className="page"><div className="loading-line">Loading product…</div></main>;
  if (!product) return <main className="page"><div className="empty-state"><h1>Product not found</h1><Link className="primary-button" to="/">Back to store</Link></div></main>;
  const galleryImages = [product.image, ...(Array.isArray(product.images) ? product.images : [])]
    .filter((image, index, list) => image && list.indexOf(image) === index);
  if (!galleryImages.length) galleryImages.push("product.png");
  const relatedProducts = products.filter((item) => item.id !== product.id && item.category === product.category).slice(0, 7);
  const discount = Number(product.discount || 0);
  const customSpecifications = product.specifications && typeof product.specifications === "object" && !Array.isArray(product.specifications)
    ? Object.entries(product.specifications)
      .map(([name, value]) => [name, name.trim().toLowerCase() === "model" ? cleanProductModel(value) : value])
      .filter(([name, value]) => name && value !== null && value !== undefined && String(value).trim())
    : [];
  const specifications = [
    ["Product", product.name],
    ["Category", product.category || "—"],
    ["Price", currency(product.price)],
    ["Offer", discount > 0 ? `${discount}% discount` : "No listed discount"],
    ["Availability", Number(product.stock) > 0 ? "In stock" : "Out of stock"],
    ["Stock available", String(product.stock ?? 0)],
    ...customSpecifications,
  ];
  return (
    <main className="product-page page">
      <div className="product-breadcrumbs"><Link to="/">Home</Link><span>›</span>{product.category && <><Link to={`/category/${encodeURIComponent(product.category)}`}>{product.category}</Link><span>›</span></>}<span>{product.name}</span></div>
      <div className="product-detail-layout">
        <section className="product-gallery-column" aria-label="Product images">
          <div className="product-gallery"><Image product={product} imageOverride={galleryImages[selectedImage]} /><button className="product-gallery-zoom" type="button" onClick={() => setZoomOpen(true)} aria-label="Zoom product image">⌕</button></div>
          <div className="product-thumbnails" aria-label="Choose product image">{galleryImages.map((image, index) => <button className={selectedImage === index ? "active" : ""} key={`${image}-${index}`} onClick={() => setSelectedImage(index)} aria-label={`Show product image ${index + 1}`} aria-current={selectedImage === index ? "true" : undefined}><Image product={product} imageOverride={image} /></button>)}</div>
        </section>
        <section className="product-details">
          <span className="eyebrow">{product.category || "FindmyGears collection"}</span>
          <h1>{product.name}</h1>
          <p className="product-description">{product.description || "Explore the product details and current availability below."}</p>
          <div className="product-price-panel"><div><span>Our price</span><strong>{currency(product.price)}</strong></div>{discount > 0 && <span className="product-offer-badge">{discount}% off</span>}</div>
          <div className={`product-stock-panel ${Number(product.stock) === 0 ? "unavailable" : Number(product.stock) <= 5 ? "low-stock" : "available"}`}><strong>{Number(product.stock) === 0 ? "Out of stock" : Number(product.stock) <= 5 ? "Low stock" : "In stock"}</strong><span>{Number(product.stock) > 0 ? `${product.stock} available` : "Check back later for availability."}</span></div>
          <div className="product-buy-actions">
            <button className="primary-button" onClick={() => addToCart(product)} disabled={Number(product.stock) === 0}>Add to cart</button>
            <button className="buy-now-button" onClick={() => addToCart(product, true)} disabled={Number(product.stock) === 0}>Buy now</button>
            <button className={`detail-heart ${wishlist.includes(product.id) ? "saved" : ""}`} onClick={() => toggleWishlist(product.id)} aria-label={wishlist.includes(product.id) ? "Remove from wishlist" : "Add to wishlist"}>♥</button>
          </div>
          <div className="product-service-notes"><p><strong>Secure checkout</strong><span>Pay using the available checkout options.</span></p><p><strong>Delivery information</strong><span>Delivery options and charges are shown at checkout.</span></p></div>
        </section>
      </div>
      <section className="product-information">
        <div className="product-information-heading"><span className="eyebrow">PRODUCT INFORMATION</span><h2>Details & specifications</h2></div>
        {product.description && <p className="product-long-description">{product.description}</p>}
        <div className="specification-table">{specifications.map(([label, value]) => <div key={label}><strong>{label}</strong><span>{value}</span></div>)}</div>
      </section>
      <ProductReviews product={product} session={session} />
      {relatedProducts.length > 0 && <ProductCarousel eyebrow="MORE TO EXPLORE" title={`More in ${product.category}`} products={relatedProducts} addToCart={addToCart} wishlist={wishlist} toggleWishlist={toggleWishlist} />}
      {zoomOpen && <div className="product-zoom-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setZoomOpen(false); }}><section className="product-zoom-dialog" role="dialog" aria-modal="true" aria-label={`${product.name} image preview`}><button type="button" onClick={() => setZoomOpen(false)} aria-label="Close image preview">×</button><Image product={product} imageOverride={galleryImages[selectedImage]} /></section></div>}
    </main>
  );
}

function ProductReviews({ product, session }) {
  const [reviews, setReviews] = useState([]);
  const [rating, setRating] = useState(0);
  const [reviewText, setReviewText] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const userId = session?.user?.id;

  useEffect(() => {
    let active = true;
    async function loadReviews() {
      setLoading(true);
      setLoadError("");
      if (!supabase) {
        setLoadError("Reviews are unavailable because Supabase is not configured.");
        setLoading(false);
        return;
      }
      try {
        const { data, error } = await supabase
          .from("product_reviews")
          .select("id, user_id, rating, review, created_at")
          .eq("product_id", product.id)
          .order("created_at", { ascending: false });
        if (error) throw error;
        if (!active) return;
        const loadedReviews = data || [];
        setReviews(loadedReviews);
        const ownReview = loadedReviews.find((item) => item.user_id === userId);
        setRating(ownReview?.rating || 0);
        setReviewText(ownReview?.review || "");
      } catch (error) {
        if (active) setLoadError(error.message);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadReviews();
    return () => { active = false; };
  }, [product.id, userId]);

  async function submitReview(event) {
    event.preventDefault();
    setFormError("");
    setNotice("");
    if (!rating) {
      setFormError("Choose a star rating before submitting.");
      return;
    }
    if (reviewText.trim().length < 5) {
      setFormError("Write at least 5 non-space characters in your review.");
      return;
    }
    if (!supabase) {
      setFormError("Reviews are unavailable because Supabase is not configured.");
      return;
    }
    setSaving(true);
    try {
      const { data, error } = await supabase
        .from("product_reviews")
        .upsert({
          product_id: product.id,
          user_id: userId,
          rating,
          review: reviewText.trim(),
        }, { onConflict: "product_id,user_id" })
        .select("id, user_id, rating, review, created_at")
        .single();
      if (error) throw error;
      setReviews((current) => [
        data,
        ...current.filter((item) => item.user_id !== userId),
      ].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)));
      setNotice("Your review has been saved.");
    } catch (error) {
      setFormError(error.message);
    } finally {
      setSaving(false);
    }
  }

  const averageRating = reviews.length
    ? reviews.reduce((sum, item) => sum + Number(item.rating), 0) / reviews.length
    : 0;
  const ownReview = reviews.some((item) => item.user_id === userId);

  return (
    <section className="product-reviews">
      <div className="product-reviews-heading">
        <div><span className="eyebrow">CUSTOMER FEEDBACK</span><h2>Ratings & reviews</h2></div>
        <div className="review-rating-summary">
          <strong>{reviews.length ? averageRating.toFixed(1) : "—"}</strong>
          <span className="review-stars" aria-label={reviews.length ? `${averageRating.toFixed(1)} out of 5 stars` : "No ratings yet"}>
            {"★".repeat(Math.round(averageRating))}{"☆".repeat(5 - Math.round(averageRating))}
          </span>
          <small>{reviews.length} {reviews.length === 1 ? "review" : "reviews"}</small>
        </div>
      </div>
      {session ? (
        <form className="product-review-form" onSubmit={submitReview}>
          <h3>{ownReview ? "Update your review" : "Rate this product"}</h3>
          <div className="review-rating-picker" role="group" aria-label="Your rating">
            {[1, 2, 3, 4, 5].map((value) => (
              <button key={value} type="button" aria-label={`${value} star${value === 1 ? "" : "s"}`} aria-pressed={rating === value} onClick={() => setRating(value)}>
                {value <= rating ? "★" : "☆"}
              </button>
            ))}
          </div>
          <label htmlFor={`review-${product.id}`}>Your review</label>
          <textarea id={`review-${product.id}`} value={reviewText} onChange={(event) => setReviewText(event.target.value)} minLength="5" maxLength="1500" required placeholder="What did you think about this product?" />
          {formError && <p className="form-error" role="alert">{formError}</p>}
          {notice && <p className="form-success" role="status">{notice}</p>}
          <button className="primary-button" type="submit" disabled={saving || loading}>{saving ? "Saving…" : ownReview ? "Update review" : "Submit review"}</button>
        </form>
      ) : (
        <div className="review-signin-prompt"><p>Sign in to rate this product and write a review.</p><Link className="primary-button" to="/login" state={{ from: window.location.pathname }} onClick={() => sessionStorage.setItem("eazydeals_auth_return_to", window.location.pathname)}>Sign in to review</Link></div>
      )}
      {loadError && <p className="form-error review-load-error" role="alert">{loadError}</p>}
      {loading ? <p className="review-status">Loading reviews…</p> : reviews.length ? (
        <div className="product-review-list">
          {reviews.map((item) => (
            <article className="product-review-card" key={item.id}>
              <div className="product-review-card-heading">
                <span>Customer</span>
                <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</time>
              </div>
              <div className="review-stars" aria-label={`${item.rating} out of 5 stars`}>{"★".repeat(Number(item.rating))}{"☆".repeat(5 - Number(item.rating))}</div>
              <p>{item.review}</p>
            </article>
          ))}
        </div>
      ) : !loadError && <p className="review-status">No reviews yet. Be the first to share your experience.</p>}
    </section>
  );
}
