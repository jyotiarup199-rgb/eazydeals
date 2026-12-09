import React from "react";
import { ProductCollectionPage } from "../components/CollectionResults.jsx";
import { useParams } from "react-router-dom";

export function BrandPage({ products, addToCart, wishlist, toggleWishlist, loading }) {
  const { name } = useParams();
  const brand = decodeURIComponent(name);
  const brandedProducts = products.filter((product) => product.name?.toLowerCase().includes(brand.toLowerCase()));
  return <ProductCollectionPage eyebrow="SHOP BY BRAND" title={brand} products={brandedProducts} addToCart={addToCart} wishlist={wishlist} toggleWishlist={toggleWishlist} loading={loading} />;
}
