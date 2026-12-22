import { useEffect, useState } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";
import ProductGrid from "../components/products/ProductGrid";
import { useProducts } from "../lib/use-products";
import type { CategoryDto } from "../types/product-api";

const sortOptions = [
  { value: "featured:desc", label: "Featured" },
  { value: "newest:desc", label: "Newest" },
  { value: "price:asc", label: "Price: low to high" },
  { value: "price:desc", label: "Price: high to low" },
];

const genderOptions = ["Men", "Women", "Unisex"];

function FilterPanel({
  categories,
  category,
  gender,
  inStock,
  onCategoryChange,
  onGenderChange,
  onInStockChange,
}: {
  categories: CategoryDto[];
  category: string;
  gender: string;
  inStock: string;
  onCategoryChange: (value: string) => void;
  onGenderChange: (value: string) => void;
  onInStockChange: (value: string) => void;
}) {
  return (
    <div className="filter-panel">
      <div className="filter-group">
        <h3>Category</h3>
        <div className="filter-options">
          <button
            type="button"
            className={category === "" ? "filter-chip active" : "filter-chip"}
            aria-pressed={category === ""}
            onClick={() => onCategoryChange("")}
          >
            All categories
          </button>
          {categories.map((item) => (
            <button
              key={item.id}
              type="button"
              className={
                category.toLowerCase() === item.slug
                  ? "filter-chip active"
                  : "filter-chip"
              }
              aria-pressed={category.toLowerCase() === item.slug}
              onClick={() => onCategoryChange(item.slug)}
            >
              {item.name}
            </button>
          ))}
        </div>
      </div>

      <div className="filter-group">
        <h3>Gender</h3>
        <div className="filter-options">
          <button
            type="button"
            className={gender === "" ? "filter-chip active" : "filter-chip"}
            aria-pressed={gender === ""}
            onClick={() => onGenderChange("")}
          >
            All
          </button>
          {genderOptions.map((option) => (
            <button
              key={option}
              type="button"
              className={gender === option ? "filter-chip active" : "filter-chip"}
              aria-pressed={gender === option}
              onClick={() => onGenderChange(option)}
            >
              {option}
            </button>
          ))}
        </div>
      </div>

      <div className="filter-group">
        <h3>Availability</h3>
        <label className="filter-check">
          <input
            type="checkbox"
            checked={inStock !== ""}
            onChange={(event) => onInStockChange(event.target.checked ? "true" : "")}
          />
          <span>In stock only</span>
        </label>
      </div>
    </div>
  );
}

function ShopPage() {
  const {
    categories,
    categoriesLoading,
    categoriesError,
    products,
    pagination,
    productsLoading,
    productsError,
    refetchProducts,
    search,
    setSearch,
    category,
    setCategory,
    gender,
    setGender,
    sort,
    setSort,
    inStock,
    setInStock,
    page,
    setPage,
    clearAllFilters,
  } = useProducts();

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [searchInput, setSearchInput] = useState(search);

  // Keep the input in sync when the URL search parameter changes externally.
  useEffect(() => {
    setSearchInput(search);
  }, [search]);

  // Debounce search input updates into the URL.
  useEffect(() => {
    const timeout = setTimeout(() => {
      if (searchInput.trim() !== search) {
        setSearch(searchInput);
      }
    }, 300);
    return () => clearTimeout(timeout);
  }, [searchInput, search, setSearch]);

  const clearAll = () => {
    setSearchInput("");
    clearAllFilters();
    setFiltersOpen(false);
  };

  const hasActiveFilters =
    Boolean(search) ||
    Boolean(category) ||
    Boolean(gender) ||
    Boolean(inStock) ||
    sort !== "featured:desc";
  const activeFilterCount =
    (search ? 1 : 0) +
    (category ? 1 : 0) +
    (gender ? 1 : 0) +
    (inStock ? 1 : 0) +
    (sort !== "featured:desc" ? 1 : 0);
  const totalCount = pagination.total || products.length;

  const filterPanel = (
    <FilterPanel
      categories={categories}
      category={category}
      gender={gender}
      inStock={inStock}
      onCategoryChange={setCategory}
      onGenderChange={setGender}
      onInStockChange={setInStock}
    />
  );

  return (
    <section className="page shop-page">
      <header className="page-head">
        <span>THE COLLECTION</span>
        <h1>Shop all</h1>
        <p>
          Considered pieces for everyday wear. Filter the collection to find
          your next essential.
        </p>
      </header>

      <div className="shop-toolbar">
        <label className="shop-search">
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search products by name"
            aria-label="Search products by name"
          />
          {searchInput && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setSearchInput("");
                setSearch("");
              }}
            >
              <X size={15} />
            </button>
          )}
        </label>

        <div className="shop-toolbar-actions">
          <button
            type="button"
            className="filter-toggle"
            onClick={() => setFiltersOpen(true)}
          >
            <SlidersHorizontal size={16} />
            Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
          </button>

          <label className="sort-control">
            <span>Sort by</span>
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value)}
            >
              {sortOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="shop-layout">
        <aside className="shop-sidebar" aria-label="Product filters">
          {categoriesLoading ? (
            <div className="filter-loading">Loading categories...</div>
          ) : categoriesError ? (
            <div className="filter-error">{categoriesError}</div>
          ) : (
            filterPanel
          )}
        </aside>

        <div className="shop-results">
          <div className="results-bar">
            <span>
              {products.length} {products.length === 1 ? "product" : "products"}
              {totalCount > products.length ? ` of ${totalCount}` : ""}
            </span>
            {hasActiveFilters && (
              <button type="button" className="text-btn" onClick={clearAll}>
                Clear all filters
              </button>
            )}
          </div>

          {productsLoading ? (
            <div className="skeleton-grid">
              {Array.from({ length: Math.min(Math.max(products.length, 3), 6) }).map((_, i) => (
                <div key={i} className="skeleton-product-card" />
              ))}
            </div>
          ) : productsError ? (
            <div className="empty-state">
              <h3>Could not load products</h3>
              <p>{productsError}</p>
              <button
                type="button"
                className="secondary-btn"
                onClick={refetchProducts}
              >
                TRY AGAIN
              </button>
            </div>
          ) : products.length > 0 ? (
            <>
              <ProductGrid products={products} />
              {pagination.totalPages > 1 && (
                <div className="pagination" aria-label="Pagination">
                  <button
                    type="button"
                    className="secondary-btn"
                    disabled={page <= 1}
                    onClick={() => setPage(page - 1)}
                  >
                    PREVIOUS
                  </button>
                  <span>
                    Page {page} of {pagination.totalPages}
                  </span>
                  <button
                    type="button"
                    className="secondary-btn"
                    disabled={page >= pagination.totalPages}
                    onClick={() => setPage(page + 1)}
                  >
                    NEXT
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="empty-state">
              <Search size={28} aria-hidden="true" />
              <h3>No products found</h3>
              <p>Try a different search or remove a few filters.</p>
              <button type="button" className="secondary-btn" onClick={clearAll}>
                Clear all filters
              </button>
            </div>
          )}
        </div>
      </div>

      {filtersOpen && (
        <>
          <button
            type="button"
            className="drawer-backdrop"
            aria-label="Close filters"
            onClick={() => setFiltersOpen(false)}
          />
          <aside className="filter-drawer" aria-label="Product filters">
            <div className="filter-drawer-head">
              <h2>Filters</h2>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close filters"
                onClick={() => setFiltersOpen(false)}
              >
                <X size={19} />
              </button>
            </div>
            {categoriesLoading ? (
              <div className="filter-loading">Loading categories...</div>
            ) : categoriesError ? (
              <div className="filter-error">{categoriesError}</div>
            ) : (
              filterPanel
            )}
            <div className="filter-drawer-foot">
              {hasActiveFilters && (
                <button type="button" className="text-btn" onClick={clearAll}>
                  Clear all filters
                </button>
              )}
              <button
                type="button"
                className="primary-btn"
                onClick={() => setFiltersOpen(false)}
              >
                View {products.length} {products.length === 1 ? "product" : "products"}
              </button>
            </div>
          </aside>
        </>
      )}
    </section>
  );
}

export default ShopPage;
