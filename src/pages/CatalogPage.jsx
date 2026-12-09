import React from "react";
import { ProductListing } from "../components/Storefront.jsx";
import { Link, useParams } from "react-router-dom";

export function CatalogPage({ products, categories, addToCart, wishlist, toggleWishlist, loading }) {
  const { name } = useParams();
  const categoryName = decodeURIComponent(name);
  const categoryIsActive = categories.some((category) => category.name === categoryName && category.is_active);
  const filtered = categoryIsActive ? products.filter((product) => product.category === categoryName) : [];
  return (
    <main className="page">
      <div className="category-pills">{categories.map((category) => <Link className={category.name === categoryName ? "active" : ""} key={category.id} to={`/category/${encodeURIComponent(category.name)}`}>{category.name}</Link>)}</div>
      <div className="section-heading"><div><span>{categoryName}</span><h2>Shop collection</h2></div></div>
      {loading ? <div className="loading-grid">{[1,2,3,4].map((n) => <div className="skeleton" key={n}></div>)}</div> :
        <ProductListing products={filtered} categories={categories} addToCart={addToCart} wishlist={wishlist} toggleWishlist={toggleWishlist} emptyTitle="No products in this category" />}
    </main>
  );
}
