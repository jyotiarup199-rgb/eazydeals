import React from "react";
import { ProductCard } from "../components/Storefront.jsx";
import { Link } from "react-router-dom";

export function WishlistPage({ products, addToCart, toggleWishlist }) {
  return (
    <main className="page">
      <div className="section-heading"><div><span>Saved for later</span><h1>My wishlist</h1></div></div>
      {!products.length ? <div className="empty-state"><h2>Your wishlist is empty</h2><Link className="primary-button" to="/">Discover products</Link></div> :
        <div className="product-grid">{products.map((product) => <ProductCard key={product.id} product={product} addToCart={addToCart} saved toggleWishlist={toggleWishlist} />)}</div>}
    </main>
  );
}
