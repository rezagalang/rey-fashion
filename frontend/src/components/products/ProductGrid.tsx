import type { ProductListItemDto } from "../../types/product-api";
import ProductCard from "./ProductCard";

interface ProductGridProps {
  products: ProductListItemDto[];
}

function ProductGrid({ products }: ProductGridProps) {
  return (
    <div className="product-grid">
      {products.map((product) => (
        <ProductCard key={product.id} product={product} />
      ))}
    </div>
  );
}

export default ProductGrid;
