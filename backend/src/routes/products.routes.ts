import { Router, type Request, type Response } from "express";
import { prisma } from "../config/prisma.js";
import { sendError } from "../utils/http.js";
import { AppError } from "../utils/app-error.js";

const productRouter = Router();

// GET /api/v1/categories
productRouter.get("/categories", async (_req: Request, res: Response) => {
  try {
    const categories = await prisma.category.findMany({
      orderBy: { slug: "asc" },
      select: { id: true, name: true, slug: true },
    });
    res.json({ success: true, data: { categories } });
  } catch (error) {
    console.error("Error fetching categories:", error);
    res.status(500).json({
      success: false,
      error: { code: "INTERNAL_ERROR", message: "Internal server error" },
    });
  }
});

// GET /api/v1/products
productRouter.get("/products", async (req: Request, res: Response) => {
  try {
    // --- Query Validation Start ---
    const rawPage = req.query.page;
    const rawLimit = req.query.limit;
    const search = (req.query.search as string) ?? "";
    const category = (req.query.category as string) ?? "";
    const gender = (req.query.gender as string) ?? "";
    const sort = (req.query.sort as string) ?? "";
    const inStock = req.query.in_stock as string ?? "";

    // page: defaults to 1 when missing; an explicitly supplied value must be a
    // positive integer (rejects "", "abc", "0", "-1", "1.5", arrays).
    let page = 1;
    if (rawPage !== undefined) {
      if (typeof rawPage !== "string" || !/^\d+$/.test(rawPage) || Number(rawPage) < 1) {
        return res.status(400).json({
          success: false,
          error: { code: "INVALID_PARAMETER", message: "Invalid page parameter" },
        });
      }
      page = Number(rawPage);
    }

    // limit: defaults to 20 when missing; an explicitly supplied value must be
    // an integer between 1 and 100 (rejects "", "abc", "0", "101", arrays).
    let limit = 20;
    if (rawLimit !== undefined) {
      if (
        typeof rawLimit !== "string" ||
        !/^\d+$/.test(rawLimit) ||
        Number(rawLimit) < 1 ||
        Number(rawLimit) > 100
      ) {
        return res.status(400).json({
          success: false,
          error: {
            code: "INVALID_PARAMETER",
            message: "Invalid limit parameter, must be between 1 and 100",
          },
        });
      }
      limit = Number(rawLimit);
    }

    // Validate gender
    const validGenders = ["MEN", "WOMEN", "UNISEX"];
    if (gender && !validGenders.includes(gender)) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_PARAMETER", message: "Invalid gender parameter, must be MEN, WOMEN, or UNISEX" },
      });
    }

    // Validate sort
    const validSorts = ["featured:desc", "newest:desc", "price:asc", "price:desc"];
    if (sort && !validSorts.includes(sort)) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_PARAMETER", message: "Invalid sort parameter, must be one of: featured:desc, newest:desc, price:asc, price:desc" },
      });
    }

    // Validate in_stock
    const validInStock = ["1", "0", "true", "false"];
    if (inStock && !validInStock.includes(inStock)) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_PARAMETER", message: "Invalid in_stock parameter, must be 1, 0, true, or false" },
      });
    }

    // Search: trim whitespace; empty string after trim => ignore
    const searchTerm = search.trim();

    // --- Query Validation End ---

    // Base where condition for public visibility
    const whereConditions: any = {
      status: "ACTIVE",
      deletedAt: null,
    };

    // Category filter
    if (category) {
      whereConditions.category = { slug: category };
    }

    // Gender filter
    if (gender) {
      whereConditions.gender = gender as "MEN" | "WOMEN" | "UNISEX";
    }

    // Search filter
    if (searchTerm) {
      whereConditions.OR = [
        { name: { contains: searchTerm, mode: "insensitive" } },
        { description: { contains: searchTerm, mode: "insensitive" } },
      ];
    }

    // In-stock filter
    if (inStock === "1" || inStock === "true") {
      whereConditions.variants = {
        some: { stock: { gt: 0 } },
      };
    } else if (inStock === "0" || inStock === "false") {
      whereConditions.variants = {
        none: { stock: { gt: 0 } },
      };
    }

    // --- Sorting Setup ---
    let orderBy: any[] = [];

    switch (sort) {
      case "featured:desc":
        orderBy = [{ featured: "desc" }, { id: "asc" }];
        break;
      case "newest:desc":
        orderBy = [{ createdAt: "desc" }, { id: "asc" }];
        break;
      case "price:asc":
        orderBy = [{ price: "asc" }, { id: "asc" }];
        break;
      case "price:desc":
        orderBy = [{ price: "desc" }, { id: "asc" }];
        break;
      default:
        orderBy = [{ featured: "desc" }, { id: "asc" }];
        break;
    }

    // Calculate skip
    const skip = (page - 1) * limit;

    // Execute count with same where conditions
    const total = await prisma.product.count({
      where: whereConditions,
    });

    // Execute findMany with pagination, where, and orderBy
    const products = await prisma.product.findMany({
      where: whereConditions,
      orderBy: orderBy,
      skip: skip,
      take: limit,
      include: {
        images: {
          orderBy: { position: "asc" },
          select: { id: true, url: true, alt: true, position: true },
        },
        category: {
          select: { id: true, name: true, slug: true },
        },
      },
    });

    // Calculate totalPages
    const totalPages = total > 0 ? Math.ceil(total / limit) : 0;

    res.json({
      success: true,
      data: {
        products,
        pagination: {
          page,
          limit,
          total,
          totalPages,
        },
      },
    });
  } catch (error) {
    console.error("Error fetching products:", error);
    res.status(500).json({
      success: false,
      error: { code: "INTERNAL_ERROR", message: "Internal server error" },
    });
  }
});

// GET /api/v1/products/:slug
productRouter.get("/products/:slug", async (req: Request, res: Response) => {
  try {
    const { slug } = req.params;

    // Find product with public visibility conditions
    const product = await prisma.product.findFirst({
      where: {
        slug: slug as string,
        status: "ACTIVE",
        deletedAt: null,
      },
      include: {
        images: {
          orderBy: { position: "asc" },
          select: { id: true, url: true, alt: true, position: true },
        },
        category: {
          select: { id: true, name: true, slug: true },
        },
        variants: {
          select: { id: true, sku: true, size: true, color: true, stock: true },
          orderBy: [{ size: "asc" }, { color: "asc" }, { id: "asc" }],
        },
      },
    });

    if (!product) {
      // Return same 404 response for: not found, DRAFT, ARCHIVED, soft-deleted
      return res.status(404).json({
        success: false,
        error: { code: "PRODUCT_NOT_FOUND", message: "Product not available" },
      });
    }

    res.json({
      success: true,
      data: { product },
    });
  } catch (error) {
    console.error("Error fetching product detail:", error);
    // Unexpected errors forwarded to centralized error handler
    res.status(500).json({
      success: false,
      error: { code: "INTERNAL_ERROR", message: "Internal server error" },
    });
  }
});

export default productRouter;
