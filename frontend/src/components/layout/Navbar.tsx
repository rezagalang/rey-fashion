import { useState, type FormEvent } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { Menu, Search, ShoppingBag, User, X } from "lucide-react";
import { useCartCount } from "../../store/cart-store";
import { useAuthStore } from "../../store/auth-store";
import { logout, logoutAll } from "../../auth/actions";

function Navbar() {
  const [searchOpen, setSearchOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const cartCount = useCartCount();
  const user = useAuthStore((state) => state.user);

  const closeAll = () => {
    setSearchOpen(false);
    setAccountOpen(false);
    setMenuOpen(false);
  };

  const handleLogout = async () => {
    await logout();
    closeAll();
  };

  const handleLogoutAll = async () => {
    await logoutAll();
    closeAll();
  };

  const toggleSearch = () => {
    setAccountOpen(false);
    setMenuOpen(false);
    setSearchOpen((open) => !open);
  };

  const toggleAccount = () => {
    setSearchOpen(false);
    setMenuOpen(false);
    setAccountOpen((open) => !open);
  };

  const toggleMenu = () => {
    setSearchOpen(false);
    setAccountOpen(false);
    setMenuOpen((open) => !open);
  };

  const handleSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = query.trim();
    navigate(trimmed ? `/shop?search=${encodeURIComponent(trimmed)}` : "/shop");
    setSearchOpen(false);
  };

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    isActive ? "nav-link active" : "nav-link";

  return (
    <>
      <div className="announcement">
        FREE SHIPPING FOR ORDERS ABOVE Rp750.000
      </div>

      <header className="navbar">
        <button
          type="button"
          className="icon-btn menu-toggle"
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
          onClick={toggleMenu}
        >
          {menuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>

        <Link to="/" className="logo" onClick={closeAll}>
          REY<span>.</span>
        </Link>

        <nav className="nav-links" aria-label="Main navigation">
          <NavLink to="/" end className={linkClass}>
            Home
          </NavLink>
          <NavLink to="/shop" className={linkClass}>
            Shop
          </NavLink>
          <Link to="/#categories" className="nav-link" onClick={closeAll}>
            Categories
          </Link>
          <Link to="/#about" className="nav-link" onClick={closeAll}>
            About
          </Link>
        </nav>

        <div className="nav-actions">
          <button
            type="button"
            className="icon-btn"
            aria-label="Search products"
            aria-expanded={searchOpen}
            onClick={toggleSearch}
          >
            <Search size={19} />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Account"
            aria-expanded={accountOpen}
            onClick={toggleAccount}
          >
            <User size={19} />
          </button>
          <Link
            to="/cart"
            className="cart-link"
            aria-label={`Shopping bag, ${cartCount} ${cartCount === 1 ? "item" : "items"}`}
            onClick={closeAll}
          >
            <ShoppingBag size={19} />
            {cartCount > 0 && <span className="cart-badge">{cartCount}</span>}
          </Link>
        </div>

        {searchOpen && (
          <div className="search-panel">
            <form onSubmit={handleSearch} role="search">
              <Search size={17} aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search for shirts, sneakers, bags..."
                aria-label="Search products"
                autoFocus
              />
              <button type="submit" className="panel-submit">
                Search
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close search"
                onClick={() => setSearchOpen(false)}
              >
                <X size={18} />
              </button>
            </form>
          </div>
        )}

        {accountOpen && (
          <>
            <button
              type="button"
              className="popover-backdrop"
              aria-label="Close account menu"
              onClick={() => setAccountOpen(false)}
            />
            <div className="account-popover">
              <span>ACCOUNT</span>
              {user ? (
                <>
                  <strong>{user.name}</strong>
                  <p>{user.email}</p>
                  <Link to="/checkout" className="text-link" onClick={closeAll}>
                    ORDER TRACKING ↗
                  </Link>
                  <button type="button" className="text-link" onClick={handleLogout}>
                    SIGN OUT
                  </button>
                  <button type="button" className="text-link" onClick={handleLogoutAll}>
                    SIGN OUT ALL
                  </button>
                </>
              ) : (
                <>
                  <strong>Welcome to REY.</strong>
                  <p>
                    Sign in and order tracking will be available here soon.
                  </p>
                  <Link to="/login" className="text-link" onClick={closeAll}>
                    SIGN IN ↗
                  </Link>
                  <Link to="/register" className="text-link" onClick={closeAll}>
                    CREATE ACCOUNT ↗
                  </Link>
                </>
              )}
            </div>
          </>
        )}

        {menuOpen && (
          <div className="mobile-menu">
            <nav aria-label="Mobile navigation">
              <Link to="/" onClick={closeAll}>
                Home
              </Link>
              <Link to="/shop" onClick={closeAll}>
                Shop
              </Link>
              <Link to="/#categories" onClick={closeAll}>
                Categories
              </Link>
              <Link to="/#about" onClick={closeAll}>
                About
              </Link>
              <Link to="/cart" onClick={closeAll}>
                Shopping bag ({cartCount})
              </Link>
            </nav>
          </div>
        )}
      </header>
    </>
  );
}

export default Navbar;
