
import "./App.css";

const categories = [
  { name: "Women", count: "Explore collection", image: "photo-1483985988355-763728e1935b" },
  { name: "Men", count: "Explore collection", image: "photo-1516257984-b1b4d707412e" },
  { name: "Shoes", count: "Explore collection", image: "photo-1542291026-7eec264c27ff" },
  { name: "Accessories", count: "Explore collection", image: "photo-1523170335258-f5ed11844a49" },
];

const products = [
  { name: "Essential Oversized Shirt", category: "Men / Clothing", price: 289000, image: "photo-1596755094514-f87e34085b2c", tag: "BEST SELLER" },
  { name: "Minimalist Daily Bag", category: "Women / Accessories", price: 425000, image: "photo-1584917865442-de89df76afd3", tag: "NEW" },
  { name: "Classic Street Sneakers", category: "Unisex / Shoes", price: 599000, image: "photo-1542291026-7eec264c27ff", tag: "POPULAR" },
  { name: "Premium Casual Jacket", category: "Unisex / Clothing", price: 475000, image: "photo-1551028719-00167b16eac5", tag: "NEW" },
];

const image = (id: string, width = 800) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${width}&q=85`;

const rupiah = (price: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(price);

function App() {
  return (
    <main>
      <div className="announcement">
        FREE SHIPPING FOR ORDERS ABOVE Rp750.000
      </div>

      <header className="navbar">
        <a href="#" className="logo">REY<span>.</span></a>

        <nav>
          <a href="#home">Home</a>
          <a href="#categories">Categories</a>
          <a href="#products">Shop</a>
          <a href="#about">About</a>
        </nav>

        <div className="nav-actions">
          <button aria-label="Search">⌕</button>
          <button aria-label="Account">♙</button>
          <button aria-label="Shopping bag">♧ <small>0</small></button>
        </div>
      </header>

      <section className="hero" id="home">
        <img
          src={image("photo-1539109136881-3be0616acf4b", 1800)}
          alt="Fashion editorial collection"
        />
        <div className="hero-overlay" />
        <div className="hero-content">
          <span>NEW COLLECTION 2026</span>
          <h1>STYLE IS A<br />WAY OF LIFE.</h1>
          <p>Discover your style. Express your identity.<br />Wear what makes you feel different.</p>
          <a href="#products" className="primary-btn">EXPLORE COLLECTION ↗</a>
        </div>
        <div className="hero-index">01 / 03</div>
      </section>

      <section className="intro" id="about">
        <span>THE REY EXPERIENCE</span>
        <h2>More than fashion.<br /><i>It's your identity.</i></h2>
        <p>
          We believe great style is not about following trends.
          It's about finding pieces that represent who you are.
        </p>
      </section>

      <section className="section" id="categories">
        <div className="section-heading">
          <div>
            <span>FIND YOUR STYLE</span>
            <h2>Shop by category</h2>
          </div>
          <a href="#products">VIEW ALL ↗</a>
        </div>

        <div className="category-grid">
          {categories.map((item) => (
            <a href="#products" className="category-card" key={item.name}>
              <img src={image(item.image)} alt={item.name} />
              <div className="category-info">
                <h3>{item.name}</h3>
                <p>{item.count} ↗</p>
              </div>
            </a>
          ))}
        </div>
      </section>

      <section className="section products-section" id="products">
        <div className="section-heading">
          <div>
            <span>CURATED FOR YOU</span>
            <h2>Featured products</h2>
          </div>
          <a href="#products">SHOP ALL ↗</a>
        </div>

        <div className="product-grid">
          {products.map((product) => (
            <article className="product-card" key={product.name}>
              <div className="product-image">
                <img src={image(product.image)} alt={product.name} />
                <span className="product-tag">{product.tag}</span>
                <button className="quick-add" aria-label={`Add ${product.name} to cart`}>+</button>
              </div>
              <p className="product-category">{product.category}</p>
              <h3>{product.name}</h3>
              <strong>{rupiah(product.price)}</strong>
            </article>
          ))}
        </div>
      </section>

      <section className="promo">
        <div>
          <span>THE NEW SEASON STARTS HERE</span>
          <h2>Find your<br /><i>next favorite.</i></h2>
          <p>Refresh your wardrobe with our latest collection.</p>
          <a href="#products" className="primary-btn">SHOP NOW ↗</a>
        </div>
        <img src={image("photo-1529139574466-a303027c1d8b")} alt="New season fashion" />
      </section>

      <section className="newsletter">
        <span>STAY IN THE LOOP</span>
        <h2>Good style. Good updates.</h2>
        <p>Be the first to know about new arrivals and exclusive offers.</p>
        <form onSubmit={(e) => e.preventDefault()}>
          <input type="email" placeholder="Enter your email address" required />
          <button type="submit">SUBSCRIBE ↗</button>
        </form>
      </section>

      <footer>
        <div className="footer-main">
          <div>
            <a href="#" className="logo">REY<span>.</span></a>
            <p>Everyday essentials.<br />Extraordinary identity.</p>
          </div>
          <div>
            <h4>EXPLORE</h4>
            <a href="#home">Home</a>
            <a href="#categories">Categories</a>
            <a href="#products">Shop</a>
          </div>
          <div>
            <h4>HELP</h4>
            <a href="#about">About us</a>
            <a href="#about">Contact</a>
            <a href="#about">Shipping & Returns</a>
          </div>
          <div>
            <h4>FOLLOW US</h4>
            <a href="#about">Instagram</a>
            <a href="#about">TikTok</a>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© 2026 REY FASHION. ALL RIGHTS RESERVED.</span>
          <span>MADE FOR YOUR EVERYDAY STYLE.</span>
        </div>
      </footer>
    </main>
  );
}

export default App;
