import { ProductListing } from "./Storefront.jsx";
import { searchProducts } from "../lib/storeUtils.js";
import React, { useEffect, useState } from "react";
export function ProductCollectionPage({ eyebrow, title, products, searchableProducts, searchTerm = "", categories = [], addToCart, wishlist, toggleWishlist, loading }) {
  const [liveSearch, setLiveSearch] = useState(searchTerm);
  useEffect(() => setLiveSearch(searchTerm), [searchTerm]);
  const listingProducts = searchableProducts ? searchProducts(searchableProducts, liveSearch) : products;
  return (
    <main className="page">
      <div className="section-heading"><div><span>{eyebrow}</span><h1>{title}</h1></div></div>
      {loading ? <div className="loading-grid">{[1,2,3,4].map((n) => <div className="skeleton" key={n}></div>)}</div> :
        <ProductListing products={listingProducts} categories={categories} searchValue={searchableProducts ? liveSearch : undefined} onSearchChange={searchableProducts ? setLiveSearch : undefined} allowCategoryFilter={Boolean(categories.length)} addToCart={addToCart} wishlist={wishlist} toggleWishlist={toggleWishlist} emptyTitle={searchableProducts ? "No matching products" : "No products available"} emptyDescription="Try changing your search or filters, or browse another collection." />}
    </main>
  );
}
