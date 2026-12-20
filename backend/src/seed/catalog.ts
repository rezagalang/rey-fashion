import type { Gender, ProductStatus } from "../../generated/prisma/client.js";

export interface SeedCategory {
  name: string;
  slug: string;
}

export interface SeedProduct {
  slug: string;
  name: string;
  description: string;
  categorySlug: string;
  gender: Gender;
  price: string;
  compareAtPrice: string | null;
  status: ProductStatus;
  featured: boolean;
  isNew: boolean;
  images: readonly string[];
}

export interface CatalogSeed {
  categories: readonly SeedCategory[];
  products: readonly SeedProduct[];
}

// Static snapshot of frontend/src/data/products.ts. Product variants are
// intentionally absent until curated size/color/stock mappings are confirmed.
export const catalogSeed: CatalogSeed = {
  categories: [
    { name: "Clothing", slug: "clothing" },
    { name: "Shoes", slug: "shoes" },
    { name: "Bags", slug: "bags" },
    { name: "Accessories", slug: "accessories" },
  ],
  products: [
    {
      slug: "essential-oversized-shirt",
      name: "Essential Oversized Shirt",
      description:
        "A relaxed take on the everyday shirt, cut from breathable cotton poplin with a dropped shoulder and a softly curved hem. Wear it buttoned for a clean line or open over a tee for an easier silhouette.",
      categorySlug: "clothing",
      gender: "MEN",
      price: "289000.00",
      compareAtPrice: null,
      status: "ACTIVE",
      featured: true,
      isNew: false,
      images: [
        "https://images.unsplash.com/photo-1596755094514-f87e34085b2c?auto=format&fit=crop&w=900&q=85",
        "https://images.unsplash.com/photo-1602810318383-e386cc2a3ccf?auto=format&fit=crop&w=900&q=85",
      ],
    },
    {
      slug: "premium-casual-jacket",
      name: "Premium Casual Jacket",
      description:
        "A lightweight layer built for transitional days. Water-resistant shell, clean concealed zip and a structured collar that holds its shape. Designed to sit over knitwear without bulk.",
      categorySlug: "clothing",
      gender: "UNISEX",
      price: "475000.00",
      compareAtPrice: null,
      status: "ACTIVE",
      featured: true,
      isNew: true,
      images: [
        "https://images.unsplash.com/photo-1551028719-00167b16eac5?auto=format&fit=crop&w=900&q=85",
        "https://images.unsplash.com/photo-1591047139829-d91aecb6caea?auto=format&fit=crop&w=900&q=85",
      ],
    },
    {
      slug: "relaxed-cotton-tee",
      name: "Relaxed Cotton Tee",
      description:
        "The foundation of a considered wardrobe. Heavyweight combed cotton, a clean ribbed collar and a boxy body that keeps its shape wash after wash.",
      categorySlug: "clothing",
      gender: "UNISEX",
      price: "149000.00",
      compareAtPrice: null,
      status: "ACTIVE",
      featured: false,
      isNew: true,
      images: [
        "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=85",
        "https://images.unsplash.com/photo-1576566588028-4147f3842f27?auto=format&fit=crop&w=900&q=85",
      ],
    },
    {
      slug: "tailored-wide-trousers",
      name: "Tailored Wide Trousers",
      description:
        "High-rise trousers with a fluid wide leg and a pressed centre crease. Cut from a wrinkle-resistant blend that moves from desk to dinner without fuss.",
      categorySlug: "clothing",
      gender: "WOMEN",
      price: "329000.00",
      compareAtPrice: null,
      status: "ACTIVE",
      featured: false,
      isNew: false,
      images: [
        "https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?auto=format&fit=crop&w=900&q=85",
        "https://images.unsplash.com/photo-1509631179647-0177331693ae?auto=format&fit=crop&w=900&q=85",
      ],
    },
    {
      slug: "classic-denim-jacket",
      name: "Classic Denim Jacket",
      description:
        "A wardrobe archive piece in rigid Japanese denim. Point collar, patch pockets and a straight fit that softens beautifully with wear.",
      categorySlug: "clothing",
      gender: "UNISEX",
      price: "459000.00",
      compareAtPrice: null,
      status: "ACTIVE",
      featured: false,
      isNew: false,
      images: [
        "https://images.unsplash.com/photo-1543076447-215ad9ba6923?auto=format&fit=crop&w=900&q=85",
        "https://images.unsplash.com/photo-1556821840-3a63f95609a7?auto=format&fit=crop&w=900&q=85",
      ],
    },
    {
      slug: "merino-knit-sweater",
      name: "Merino Knit Sweater",
      description:
        "Fine-gauge merino with a subtle drape and a round neckline. Naturally temperature-regulating, soft against the skin and light enough to layer all year.",
      categorySlug: "clothing",
      gender: "WOMEN",
      price: "389000.00",
      compareAtPrice: null,
      status: "ACTIVE",
      featured: true,
      isNew: false,
      images: [
        "https://images.unsplash.com/photo-1434389677669-e08b4cac3105?auto=format&fit=crop&w=900&q=85",
        "https://images.unsplash.com/photo-1485968579580-b6d095142e6e?auto=format&fit=crop&w=900&q=85",
      ],
    },
    {
      slug: "pleated-midi-dress",
      name: "Pleated Midi Dress",
      description:
        "An understated evening option with knife pleats that catch the light. Defined waist, fluid midi length and a fabric that travels well.",
      categorySlug: "clothing",
      gender: "WOMEN",
      price: "529000.00",
      compareAtPrice: null,
      status: "ACTIVE",
      featured: true,
      isNew: true,
      images: [
        "https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=900&q=85",
        "https://images.unsplash.com/photo-1445205170230-053b83016050?auto=format&fit=crop&w=900&q=85",
      ],
    },
    {
      slug: "classic-street-sneakers",
      name: "Classic Street Sneakers",
      description:
        "A clean low-top silhouette in soft leather with a cupsole that feels broken in from day one. The pair that works with everything you already own.",
      categorySlug: "shoes",
      gender: "UNISEX",
      price: "599000.00",
      compareAtPrice: null,
      status: "ACTIVE",
      featured: true,
      isNew: false,
      images: [
        "https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=900&q=85",
        "https://images.unsplash.com/photo-1595950653106-6c9ebd614d3a?auto=format&fit=crop&w=900&q=85",
      ],
    },
    {
      slug: "leather-court-sneakers",
      name: "Leather Court Sneakers",
      description:
        "A minimal court shoe in full-grain leather with tonal stitching and a slim rubber sole. Refined enough for tailoring, easy enough for weekends.",
      categorySlug: "shoes",
      gender: "MEN",
      price: "749000.00",
      compareAtPrice: null,
      status: "ACTIVE",
      featured: false,
      isNew: true,
      images: [
        "https://images.unsplash.com/photo-1600185365483-26d7a4cc7519?auto=format&fit=crop&w=900&q=85",
        "https://images.unsplash.com/photo-1608231387042-66d1773070a5?auto=format&fit=crop&w=900&q=85",
      ],
    },
    {
      slug: "minimal-heeled-sandals",
      name: "Minimal Heeled Sandals",
      description:
        "A single-strap sandal on a sculpted block heel. Soft leather lining and a balanced height that stays comfortable through the evening.",
      categorySlug: "shoes",
      gender: "WOMEN",
      price: "489000.00",
      compareAtPrice: null,
      status: "ACTIVE",
      featured: false,
      isNew: false,
      images: [
        "https://images.unsplash.com/photo-1543163521-1bf539c55dd2?auto=format&fit=crop&w=900&q=85",
        "https://images.unsplash.com/photo-1596703263926-eb0762ee17e4?auto=format&fit=crop&w=900&q=85",
      ],
    },
    {
      slug: "minimalist-daily-bag",
      name: "Minimalist Daily Bag",
      description:
        "A compact shoulder bag with a clean flap closure and a suede-lined interior. Fits a phone, card holder and the essentials you actually carry.",
      categorySlug: "bags",
      gender: "WOMEN",
      price: "425000.00",
      compareAtPrice: null,
      status: "ACTIVE",
      featured: true,
      isNew: true,
      images: [
        "https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=900&q=85",
        "https://images.unsplash.com/photo-1590874103328-eac38a683ce7?auto=format&fit=crop&w=900&q=85",
      ],
    },
    {
      slug: "structured-leather-tote",
      name: "Structured Leather Tote",
      description:
        "An everyday tote with a rigid base, magnetic closure and an internal zip pocket. Sized for a 14-inch laptop without losing its shape.",
      categorySlug: "bags",
      gender: "WOMEN",
      price: "689000.00",
      compareAtPrice: null,
      status: "ACTIVE",
      featured: false,
      isNew: false,
      images: [
        "https://images.unsplash.com/photo-1614252369475-531eba835eb1?auto=format&fit=crop&w=900&q=85",
        "https://images.unsplash.com/photo-1548036328-c9fa89d128fa?auto=format&fit=crop&w=900&q=85",
      ],
    },
    {
      slug: "canvas-weekender",
      name: "Canvas Weekender",
      description:
        "A soft-structured carry-all in heavyweight canvas with leather handles and a removable strap. Built for two nights away and the overhead bin.",
      categorySlug: "bags",
      gender: "UNISEX",
      price: "379000.00",
      compareAtPrice: null,
      status: "ACTIVE",
      featured: false,
      isNew: true,
      images: [
        "https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=900&q=85",
        "https://images.unsplash.com/photo-1601924994987-69e26d50dc26?auto=format&fit=crop&w=900&q=85",
      ],
    },
    {
      slug: "heritage-leather-watch",
      name: "Heritage Leather Watch",
      description:
        "A restrained 38mm case on a hand-finished leather strap. Swiss quartz movement, sapphire crystal and a dial that keeps things quiet.",
      categorySlug: "accessories",
      gender: "MEN",
      price: "899000.00",
      compareAtPrice: null,
      status: "ACTIVE",
      featured: true,
      isNew: false,
      images: [
        "https://images.unsplash.com/photo-1523170335258-f5ed11844a49?auto=format&fit=crop&w=900&q=85",
        "https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=900&q=85",
      ],
    },
    {
      slug: "acetate-sunglasses",
      name: "Acetate Sunglasses",
      description:
        "A classic angular frame in polished acetate with UV400 lenses. Lightweight, comfortable and quietly confident.",
      categorySlug: "accessories",
      gender: "UNISEX",
      price: "259000.00",
      compareAtPrice: null,
      status: "ACTIVE",
      featured: false,
      isNew: true,
      images: [
        "https://images.unsplash.com/photo-1509941943102-10c232535736?auto=format&fit=crop&w=900&q=85",
        "https://images.unsplash.com/photo-1572635196237-14b3f281503f?auto=format&fit=crop&w=900&q=85",
      ],
    },
    {
      slug: "slim-leather-belt",
      name: "Slim Leather Belt",
      description:
        "A 30mm leather belt with a brushed metal buckle and a clean edge finish. The kind of detail that quietly holds an outfit together.",
      categorySlug: "accessories",
      gender: "MEN",
      price: "219000.00",
      compareAtPrice: null,
      status: "ACTIVE",
      featured: false,
      isNew: false,
      images: [
        "https://images.unsplash.com/photo-1611085583191-a3b181a88401?auto=format&fit=crop&w=900&q=85",
        "https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=900&q=85",
      ],
    },
  ],
};
