import React from "react";
import { publicImageSource } from "../lib/storeUtils.js";
import { Link } from "react-router-dom";

export function CategoryDirectoryPage({ categories }) {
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
  return (
    <main className="page">
      <div className="section-heading"><div><span>EXPLORE THE STORE</span><h1>All categories</h1></div></div>
      <div className="category-directory">{categories.map((category) => <Link to={`/category/${encodeURIComponent(category.name)}`} key={category.id}><img src={publicImageSource(category.image) || categoryArtwork[category.name] || "/images/product.png"} alt="" onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = "/images/product.png"; }} /><span>{category.name}</span><b>Browse →</b></Link>)}</div>
    </main>
  );
}
