import { Link } from "react-router-dom";

function Footer() {
  return (
    <footer>
      <div className="footer-main">
        <div>
          <Link to="/" className="logo">
            REY<span>.</span>
          </Link>
          <p>
            Everyday essentials.
            <br />
            Extraordinary identity.
          </p>
        </div>
        <div>
          <h4>EXPLORE</h4>
          <Link to="/">Home</Link>
          <Link to="/shop">Shop</Link>
          <Link to="/#categories">Categories</Link>
          <Link to="/#about">About</Link>
        </div>
        <div>
          <h4>HELP</h4>
          <Link to="/#about">About us</Link>
          <Link to="/#about">Contact</Link>
          <Link to="/cart">Shipping &amp; Returns</Link>
        </div>
        <div>
          <h4>FOLLOW US</h4>
          <a href="https://instagram.com" target="_blank" rel="noreferrer">
            Instagram
          </a>
          <a href="https://tiktok.com" target="_blank" rel="noreferrer">
            TikTok
          </a>
        </div>
      </div>
      <div className="footer-bottom">
        <span>© 2026 REY FASHION. ALL RIGHTS RESERVED.</span>
        <span>MADE FOR YOUR EVERYDAY STYLE.</span>
      </div>
    </footer>
  );
}

export default Footer;
