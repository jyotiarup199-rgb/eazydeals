import React from "react";
import { Image } from "../components/Storefront.jsx";
import { currency } from "../lib/storeUtils.js";
import { Link } from "react-router-dom";

export function CartPage({ cart, updateQuantity }) {
  const total = cart.reduce((sum, item) => sum + Number(item.price) * item.quantity, 0);
  return (
    <main className="page cart-page">
      <div className="section-heading"><div><span>Your bag</span><h1>Shopping cart</h1></div></div>
      {!cart.length ? <div className="empty-state"><h2>Your cart is empty</h2><Link className="primary-button" to="/">Continue shopping</Link></div> :
        <div className="cart-layout">
          <div className="cart-items">
            {cart.map((item) => (
              <article className="cart-item" key={item.id}>
                <Link className="cart-product-image" to={`/product/${item.id}`} aria-label={`View ${item.name}`}><Image product={item} /></Link>
                <div><span>{item.category}</span><h2><Link className="product-open product-title-open" to={`/product/${item.id}`}>{item.name}</Link></h2><strong>{currency(item.price)}</strong></div>
                <div className="quantity"><button onClick={() => updateQuantity(item.id, item.quantity - 1)} aria-label="Decrease">−</button><span>{item.quantity}</span><button onClick={() => updateQuantity(item.id, item.quantity + 1)} aria-label="Increase">+</button></div>
                <button className="remove" onClick={() => updateQuantity(item.id, 0)}>Remove</button>
              </article>
            ))}
          </div>
          <aside className="order-summary"><span>Items subtotal</span><h2>{currency(total)}</h2><p>Shipping and any configured tax are calculated at checkout.</p><Link className="primary-button" to="/checkout">Proceed to checkout</Link></aside>
        </div>}
    </main>
  );
}
