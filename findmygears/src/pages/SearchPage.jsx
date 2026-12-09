import React from "react";
import { ProductCollectionPage } from "../components/CollectionResults.jsx";

export function SearchPage({ products, searchTerm, categories, addToCart, wishlist, toggleWishlist, loading }) {
  return (
    <ProductCollectionPage
      eyebrow="SEARCH"
      title={searchTerm ? `Results for “${searchTerm}”` : "Search products"}
      products={products}
      searchableProducts={products}
      searchTerm={searchTerm}
      categories={categories}
      addToCart={addToCart}
      wishlist={wishlist}
      toggleWishlist={toggleWishlist}
      loading={loading}
    />
  );
}
