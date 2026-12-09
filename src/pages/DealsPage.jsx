import React from "react";
import { ProductCollectionPage } from "../components/CollectionResults.jsx";

export function DealsPage({ products, categories, addToCart, wishlist, toggleWishlist, loading }) {
  const discountedProducts = products
    .filter((product) => Number(product.discount) > 0)
    .sort((left, right) => Number(right.discount) - Number(left.discount));

  return (
    <ProductCollectionPage
      eyebrow="LIMITED-TIME SAVINGS"
      title="Today’s deals"
      products={discountedProducts}
      categories={categories}
      addToCart={addToCart}
      wishlist={wishlist}
      toggleWishlist={toggleWishlist}
      loading={loading}
    />
  );
}
