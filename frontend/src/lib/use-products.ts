import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  fetchCategories,
  fetchProducts,
  fetchProductBySlug,
  isProductApiError,
} from "../api/product-api";
import type {
  CategoryDto,
  ProductDetailDto,
  ProductListItemDto,
  ProductVariantDto,
} from "../types/product-api";

export type {
  CategoryDto,
  ProductDetailDto,
  ProductListItemDto,
  ProductVariantDto,
};

export interface UseProductsReturn {
  categories: CategoryDto[];
  categoriesLoading: boolean;
  categoriesError: string | null;

  products: ProductListItemDto[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  productsLoading: boolean;
  productsError: string | null;
  refetchProducts: () => void;

  search: string;
  setSearch: (value: string) => void;

  category: string;
  setCategory: (value: string) => void;

  gender: string;
  setGender: (value: string) => void;

  sort: string;
  setSort: (value: string) => void;

  inStock: string;
  setInStock: (value: string) => void;

  page: number;
  setPage: (value: number) => void;

  limit: number;
  setLimit: (value: number) => void;

  clearAllFilters: () => void;
}

export interface UseProductDetailReturn {
  product: (ProductListItemDto & { variants: ProductVariantDto[] }) | null;
  detailLoading: boolean;
  detailError: string | null;
  notFound: boolean;
  refetchDetail: () => void;
}

export function useProducts(): UseProductsReturn {
  const [searchParams, setSearchParams] = useSearchParams();

  const search = searchParams.get("search") ?? "";
  const category = searchParams.get("category") ?? "";
  const gender = searchParams.get("gender") ?? "";
  const sort = searchParams.get("sort") || "featured:desc";
  const inStock = searchParams.get("in_stock") ?? "";

  const pageRaw = Number(searchParams.get("page") ?? "1");
  const page = Number.isSafeInteger(pageRaw) && pageRaw >= 1 ? pageRaw : 1;
  const limitRaw = Number(searchParams.get("limit") ?? "20");
  const limit =
    Number.isSafeInteger(limitRaw) && limitRaw >= 1 && limitRaw <= 100
      ? limitRaw
      : 20;

  const [reloadToken, setReloadToken] = useState(0);

  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoriesError, setCategoriesError] = useState<string | null>(null);

  const [products, setProducts] = useState<ProductListItemDto[]>([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 0,
  });
  const [productsLoading, setProductsLoading] = useState(false);
  const [productsError, setProductsError] = useState<string | null>(null);

  // React Router's setSearchParams captures the params from the render it was
  // created in, so two setter calls in one tick would overwrite each other.
  // Keep a pending URLSearchParams chain and stable refs so updates compose and
  // setter identities remain stable across renders.
  const latestSearchParamsRef = useRef(searchParams);
  latestSearchParamsRef.current = searchParams;
  const pendingSearchParamsRef = useRef<URLSearchParams | null>(null);
  const setSearchParamsRef = useRef(setSearchParams);
  setSearchParamsRef.current = setSearchParams;

  useEffect(() => {
    pendingSearchParamsRef.current = null;
  }, [searchParams]);

  const commitParams = useCallback(
    (mutate: (params: URLSearchParams) => void) => {
      const base =
        pendingSearchParamsRef.current ??
        new URLSearchParams(latestSearchParamsRef.current);
      const next = new URLSearchParams(base);
      mutate(next);
      pendingSearchParamsRef.current = next;
      setSearchParamsRef.current(next, { replace: true });
    },
    [],
  );

  const updateParam = useCallback(
    (key: string, value: string, resetPage = true) => {
      commitParams((next) => {
        if (value.trim()) next.set(key, value);
        else next.delete(key);
        if (resetPage && key !== "page") next.set("page", "1");
      });
    },
    [commitParams],
  );

  const setSearch = useCallback(
    (value: string) => updateParam("search", value),
    [updateParam],
  );
  const setCategory = useCallback(
    (value: string) => updateParam("category", value),
    [updateParam],
  );
  const setGender = useCallback(
    (value: string) => updateParam("gender", value),
    [updateParam],
  );
  const setSort = useCallback(
    (value: string) =>
      updateParam("sort", value === "featured:desc" ? "" : value),
    [updateParam],
  );
  const setInStock = useCallback(
    (value: string) => updateParam("in_stock", value),
    [updateParam],
  );
  const setPage = useCallback(
    (value: number) => {
      const safePage = Number.isSafeInteger(value) && value >= 1 ? value : 1;
      updateParam("page", String(safePage), false);
    },
    [updateParam],
  );
  const setLimit = useCallback(
    (value: number) => {
      const safeLimit =
        Number.isSafeInteger(value) && value >= 1 && value <= 100 ? value : 20;
      updateParam("limit", String(safeLimit), false);
    },
    [updateParam],
  );
  const clearAllFilters = useCallback(() => {
    commitParams((next) => {
      for (const key of [
        "search",
        "category",
        "gender",
        "in_stock",
        "sort",
        "page",
        "limit",
      ]) {
        next.delete(key);
      }
    });
  }, [commitParams]);

  // Fetch categories once.
  useEffect(() => {
    let cancelled = false;
    async function loadCategories() {
      setCategoriesLoading(true);
      setCategoriesError(null);
      try {
        const result = await fetchCategories();
        if (cancelled) return;
        if (result.success && result.data) {
          setCategories(result.data.categories);
        } else {
          setCategoriesError("Failed to load categories");
        }
      } catch (err) {
        if (cancelled) return;
        setCategoriesError(
          isProductApiError(err) ? err.message : "Failed to load categories",
        );
      } finally {
        if (!cancelled) setCategoriesLoading(false);
      }
    }
    void loadCategories();
    return () => {
      cancelled = true;
    };
  }, []);

  // Fetch products with current URL-driven params.
  useEffect(() => {
    let cancelled = false;
    async function loadProducts() {
      setProductsLoading(true);
      setProductsError(null);
      try {
        const result = await fetchProducts({
          page,
          limit,
          search,
          category: category ? category.toLowerCase() : "",
          gender: gender ? gender.toUpperCase() : "",
          sort,
          in_stock: inStock,
        });
        if (cancelled) return;
        if (result.success && result.data) {
          setProducts(result.data.products);
          setPagination(result.data.pagination);
        }
      } catch (err) {
        if (cancelled) return;
        setProductsError(
          isProductApiError(err) ? err.message : "Failed to load products",
        );
      } finally {
        if (!cancelled) setProductsLoading(false);
      }
    }
    void loadProducts();
    return () => {
      cancelled = true;
    };
  }, [page, limit, search, category, gender, sort, inStock, reloadToken]);

  const refetchProducts = useCallback(() => {
    setReloadToken((value) => value + 1);
  }, []);

  return {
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

    limit,
    setLimit,

    clearAllFilters,
  };
}

export function useProductDetail(slug: string): UseProductDetailReturn {
  const [product, setProduct] = useState<
    (ProductListItemDto & { variants: ProductVariantDto[] }) | null
  >(null);
  const [detailLoading, setDetailLoading] = useState(true);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;

    if (!slug) {
      setProduct(null);
      setDetailLoading(false);
      setNotFound(true);
      return;
    }

    async function loadDetail() {
      setDetailLoading(true);
      setDetailError(null);
      setNotFound(false);
      try {
        const result = await fetchProductBySlug(slug);
        if (cancelled) return;
        if (result.success && result.data?.product) {
          setProduct(result.data.product);
        } else {
          setNotFound(true);
        }
      } catch (err) {
        if (cancelled) return;
        if (
          isProductApiError(err) &&
          (err.status === 404 || err.code === "PRODUCT_NOT_FOUND")
        ) {
          setNotFound(true);
        } else {
          setDetailError(
            isProductApiError(err) ? err.message : "Failed to load product",
          );
        }
      } finally {
        if (!cancelled) setDetailLoading(false);
      }
    }

    void loadDetail();
    return () => {
      cancelled = true;
    };
  }, [slug, reloadToken]);

  const refetchDetail = useCallback(() => {
    setReloadToken((value) => value + 1);
  }, []);

  return {
    product,
    detailLoading,
    detailError,
    notFound,
    refetchDetail,
  };
}

export interface UseRelatedProductsReturn {
  products: ProductListItemDto[];
  relatedLoading: boolean;
}

/**
 * Load related products independently from the main product detail request.
 * Failures are isolated and resolve to an empty list so the detail page and
 * Add to Cart remain usable.
 */
export function useRelatedProducts(
  categorySlug: string | undefined,
  currentSlug: string | undefined,
): UseRelatedProductsReturn {
  const [products, setProducts] = useState<ProductListItemDto[]>([]);
  const [relatedLoading, setRelatedLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!categorySlug || !currentSlug) {
      setProducts([]);
      setRelatedLoading(false);
      return;
    }
    const relatedCategorySlug = categorySlug;
    const relatedCurrentSlug = currentSlug;

    async function loadRelated() {
      setRelatedLoading(true);
      try {
        const result = await fetchProducts({
          category: relatedCategorySlug.toLowerCase(),
          limit: 5,
        });
        if (cancelled) return;
        const related = result.data.products
          .filter((product) => product.slug !== relatedCurrentSlug)
          .slice(0, 4);
        setProducts(related);
      } catch {
        if (cancelled) return;
        setProducts([]);
      } finally {
        if (!cancelled) setRelatedLoading(false);
      }
    }

    void loadRelated();
    return () => {
      cancelled = true;
    };
  }, [categorySlug, currentSlug]);

  return { products, relatedLoading };
}
