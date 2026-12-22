import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import ProductGrid from "../components/products/ProductGrid";
import { featuredProducts } from "../data/products";
import type { ProductListItemDto } from "../types/product-api";

const image = (id: string, width = 800) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${width}&q=85`;

const categoryCards = [
  {
    name: "Women",
    to: "/shop?gender=Women",
    image: "photo-1483985988355-763728e1935b",
  },
  {
    name: "Men",
    to: "/shop?gender=Men",
    image: "photo-1516257984-b1b4d707412e",
  },
  {
    name: "Shoes",
    to: "/shop?category=Shoes",
    image: "photo-1542291026-7eec264c27ff",
  },
  {
    name: "Accessories",
    to: "/shop?category=Accessories",
    image: "photo-1523170335258-f5ed11844a49",
  },
];

function HomePage() {
  const [email, setEmail] = useState("");
  const [subscribed, setSubscribed] = useState(false);
  const featured: ProductListItemDto[] = featuredProducts.slice(0, 4).map((product) => ({
    id: product.id,
    slug: product.slug,
    name: product.name,
    description: product.description,
    price: product.price,
    category: {
      id: product.category.toLowerCase(),
      name: product.category,
      slug: product.category.toLowerCase(),
    },
    gender:
      product.gender === "Men"
        ? "MEN"
        : product.gender === "Women"
          ? "WOMEN"
          : "UNISEX",
    images: product.images.map((url, index) => ({
      id: `${product.id}-${index}`,
      url,
      alt: product.name,
      position: index,
    })),
    featured: product.featured,
    isNew: product.isNew,
  }));

  const handleSubscribe = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!email.trim()) return;
    setSubscribed(true);
    setEmail("");
  };

  return (
    <>
      <section className="hero" id="home">
        <img
          src={image("photo-1539109136881-3be0616acf4b", 1800)}
          alt="Fashion editorial collection"
        />
        <div className="hero-overlay" />
        <div className="hero-content">
          <span>NEW COLLECTION 2026</span>
          <h1>
            STYLE IS A<br />
            WAY OF LIFE.
          </h1>
          <p>
            Discover your style. Express your identity.
            <br />
            Wear what makes you feel different.
          </p>
          <Link to="/shop" className="primary-btn">
            EXPLORE COLLECTION ↗
          </Link>
        </div>
        <div className="hero-index">01 / 03</div>
      </section>

      <section className="intro" id="about">
        <span>THE REY EXPERIENCE</span>
        <h2>
          More than fashion.
          <br />
          <i>It's your identity.</i>
        </h2>
        <p>
          We believe great style is not about following trends. It's about
          finding pieces that represent who you are.
        </p>
      </section>

      <section className="section" id="categories">
        <div className="section-heading">
          <div>
            <span>FIND YOUR STYLE</span>
            <h2>Shop by category</h2>
          </div>
          <Link to="/shop">VIEW ALL ↗</Link>
        </div>

        <div className="category-grid">
          {categoryCards.map((item) => (
            <Link to={item.to} className="category-card" key={item.name}>
              <img src={image(item.image)} alt={item.name} loading="lazy" />
              <div className="category-info">
                <h3>{item.name}</h3>
                <p>Explore collection ↗</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="section products-section" id="products">
        <div className="section-heading">
          <div>
            <span>CURATED FOR YOU</span>
            <h2>Featured products</h2>
          </div>
          <Link to="/shop">SHOP ALL ↗</Link>
        </div>

        <ProductGrid products={featured} />
      </section>

      <section className="promo">
        <div>
          <span>THE NEW SEASON STARTS HERE</span>
          <h2>
            Find your
            <br />
            <i>next favorite.</i>
          </h2>
          <p>Refresh your wardrobe with our latest collection.</p>
          <Link to="/shop" className="primary-btn">
            SHOP NOW ↗
          </Link>
        </div>
        <img
          src={image("photo-1529139574466-a303027c1d8b")}
          alt="New season fashion"
          loading="lazy"
        />
      </section>

      <section className="newsletter">
        <span>STAY IN THE LOOP</span>
        <h2>Good style. Good updates.</h2>
        <p>Be the first to know about new arrivals and exclusive offers.</p>
        <form onSubmit={handleSubscribe}>
          <input
            type="email"
            placeholder="Enter your email address"
            aria-label="Email address"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setSubscribed(false);
            }}
            required
          />
          <button type="submit">SUBSCRIBE ↗</button>
        </form>
        {subscribed && (
          <p className="newsletter-success" role="status">
            You're on the list. Welcome to REY.
          </p>
        )}
      </section>
    </>
  );
}

export default HomePage;
