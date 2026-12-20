import type { Category, Gender, Product } from "../types/product";

const image = (id: string, width = 900) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${width}&q=85`;

export const categories: Category[] = [
  "Clothing",
  "Shoes",
  "Bags",
  "Accessories",
];

export const genders: Gender[] = ["Men", "Women", "Unisex"];

export const colorHex: Record<string, string> = {
  Ivory: "#f1ece2",
  White: "#f8f8f6",
  Black: "#171717",
  "Warm Beige": "#c9ac8c",
  Beige: "#d9c6aa",
  Olive: "#6d6b4e",
  Navy: "#252c3a",
  Blue: "#4d6b86",
  Grey: "#9a9a9a",
  Brown: "#6b4f3a",
  Tan: "#b98d63",
  Silver: "#c4c4c4",
};

export const products: Product[] = [
  {
    id: "p-01",
    slug: "essential-oversized-shirt",
    name: "Essential Oversized Shirt",
    description:
      "A relaxed take on the everyday shirt, cut from breathable cotton poplin with a dropped shoulder and a softly curved hem. Wear it buttoned for a clean line or open over a tee for an easier silhouette.",
    price: 289000,
    category: "Clothing",
    gender: "Men",
    images: [
      image("photo-1596755094514-f87e34085b2c"),
      image("photo-1602810318383-e386cc2a3ccf"),
    ],
    availableSizes: ["S", "M", "L", "XL"],
    availableColors: ["White", "Black", "Warm Beige"],
    stock: 18,
    featured: true,
    isNew: false,
  },
  {
    id: "p-02",
    slug: "premium-casual-jacket",
    name: "Premium Casual Jacket",
    description:
      "A lightweight layer built for transitional days. Water-resistant shell, clean concealed zip and a structured collar that holds its shape. Designed to sit over knitwear without bulk.",
    price: 475000,
    category: "Clothing",
    gender: "Unisex",
    images: [
      image("photo-1551028719-00167b16eac5"),
      image("photo-1591047139829-d91aecb6caea"),
    ],
    availableSizes: ["S", "M", "L", "XL"],
    availableColors: ["Black", "Olive", "Beige"],
    stock: 9,
    featured: true,
    isNew: true,
  },
  {
    id: "p-03",
    slug: "relaxed-cotton-tee",
    name: "Relaxed Cotton Tee",
    description:
      "The foundation of a considered wardrobe. Heavyweight combed cotton, a clean ribbed collar and a boxy body that keeps its shape wash after wash.",
    price: 149000,
    category: "Clothing",
    gender: "Unisex",
    images: [
      image("photo-1521572163474-6864f9cf17ab"),
      image("photo-1576566588028-4147f3842f27"),
    ],
    availableSizes: ["XS", "S", "M", "L", "XL"],
    availableColors: ["White", "Black", "Grey"],
    stock: 40,
    featured: false,
    isNew: true,
  },
  {
    id: "p-04",
    slug: "tailored-wide-trousers",
    name: "Tailored Wide Trousers",
    description:
      "High-rise trousers with a fluid wide leg and a pressed centre crease. Cut from a wrinkle-resistant blend that moves from desk to dinner without fuss.",
    price: 329000,
    category: "Clothing",
    gender: "Women",
    images: [
      image("photo-1594633312681-425c7b97ccd1"),
      image("photo-1509631179647-0177331693ae"),
    ],
    availableSizes: ["XS", "S", "M", "L"],
    availableColors: ["Black", "Beige", "Navy"],
    stock: 12,
    featured: false,
    isNew: false,
  },
  {
    id: "p-05",
    slug: "classic-denim-jacket",
    name: "Classic Denim Jacket",
    description:
      "A wardrobe archive piece in rigid Japanese denim. Point collar, patch pockets and a straight fit that softens beautifully with wear.",
    price: 459000,
    category: "Clothing",
    gender: "Unisex",
    images: [
      image("photo-1543076447-215ad9ba6923"),
      image("photo-1556821840-3a63f95609a7"),
    ],
    availableSizes: ["S", "M", "L"],
    availableColors: ["Blue", "Black"],
    stock: 0,
    featured: false,
    isNew: false,
  },
  {
    id: "p-06",
    slug: "merino-knit-sweater",
    name: "Merino Knit Sweater",
    description:
      "Fine-gauge merino with a subtle drape and a round neckline. Naturally temperature-regulating, soft against the skin and light enough to layer all year.",
    price: 389000,
    category: "Clothing",
    gender: "Women",
    images: [
      image("photo-1434389677669-e08b4cac3105"),
      image("photo-1485968579580-b6d095142e6e"),
    ],
    availableSizes: ["S", "M", "L"],
    availableColors: ["Ivory", "Brown", "Black"],
    stock: 15,
    featured: true,
    isNew: false,
  },
  {
    id: "p-07",
    slug: "pleated-midi-dress",
    name: "Pleated Midi Dress",
    description:
      "An understated evening option with knife pleats that catch the light. Defined waist, fluid midi length and a fabric that travels well.",
    price: 529000,
    category: "Clothing",
    gender: "Women",
    images: [
      image("photo-1490481651871-ab68de25d43d"),
      image("photo-1445205170230-053b83016050"),
    ],
    availableSizes: ["XS", "S", "M", "L"],
    availableColors: ["Black", "Warm Beige"],
    stock: 7,
    featured: true,
    isNew: true,
  },
  {
    id: "p-08",
    slug: "classic-street-sneakers",
    name: "Classic Street Sneakers",
    description:
      "A clean low-top silhouette in soft leather with a cupsole that feels broken in from day one. The pair that works with everything you already own.",
    price: 599000,
    category: "Shoes",
    gender: "Unisex",
    images: [
      image("photo-1542291026-7eec264c27ff"),
      image("photo-1595950653106-6c9ebd614d3a"),
    ],
    availableSizes: ["39", "40", "41", "42", "43", "44"],
    availableColors: ["White", "Black"],
    stock: 22,
    featured: true,
    isNew: false,
  },
  {
    id: "p-09",
    slug: "leather-court-sneakers",
    name: "Leather Court Sneakers",
    description:
      "A minimal court shoe in full-grain leather with tonal stitching and a slim rubber sole. Refined enough for tailoring, easy enough for weekends.",
    price: 749000,
    category: "Shoes",
    gender: "Men",
    images: [
      image("photo-1600185365483-26d7a4cc7519"),
      image("photo-1608231387042-66d1773070a5"),
    ],
    availableSizes: ["40", "41", "42", "43", "44"],
    availableColors: ["White", "Tan"],
    stock: 6,
    featured: false,
    isNew: true,
  },
  {
    id: "p-10",
    slug: "minimal-heeled-sandals",
    name: "Minimal Heeled Sandals",
    description:
      "A single-strap sandal on a sculpted block heel. Soft leather lining and a balanced height that stays comfortable through the evening.",
    price: 489000,
    category: "Shoes",
    gender: "Women",
    images: [
      image("photo-1543163521-1bf539c55dd2"),
      image("photo-1596703263926-eb0762ee17e4"),
    ],
    availableSizes: ["36", "37", "38", "39", "40"],
    availableColors: ["Black", "Tan"],
    stock: 0,
    featured: false,
    isNew: false,
  },
  {
    id: "p-11",
    slug: "minimalist-daily-bag",
    name: "Minimalist Daily Bag",
    description:
      "A compact shoulder bag with a clean flap closure and a suede-lined interior. Fits a phone, card holder and the essentials you actually carry.",
    price: 425000,
    category: "Bags",
    gender: "Women",
    images: [
      image("photo-1584917865442-de89df76afd3"),
      image("photo-1590874103328-eac38a683ce7"),
    ],
    availableSizes: ["One Size"],
    availableColors: ["Black", "Brown"],
    stock: 14,
    featured: true,
    isNew: true,
  },
  {
    id: "p-12",
    slug: "structured-leather-tote",
    name: "Structured Leather Tote",
    description:
      "An everyday tote with a rigid base, magnetic closure and an internal zip pocket. Sized for a 14-inch laptop without losing its shape.",
    price: 689000,
    category: "Bags",
    gender: "Women",
    images: [
      image("photo-1614252369475-531eba835eb1"),
      image("photo-1548036328-c9fa89d128fa"),
    ],
    availableSizes: ["One Size"],
    availableColors: ["Black", "Tan", "Brown"],
    stock: 5,
    featured: false,
    isNew: false,
  },
  {
    id: "p-13",
    slug: "canvas-weekender",
    name: "Canvas Weekender",
    description:
      "A soft-structured carry-all in heavyweight canvas with leather handles and a removable strap. Built for two nights away and the overhead bin.",
    price: 379000,
    category: "Bags",
    gender: "Unisex",
    images: [
      image("photo-1553062407-98eeb64c6a62"),
      image("photo-1601924994987-69e26d50dc26"),
    ],
    availableSizes: ["One Size"],
    availableColors: ["Beige", "Olive", "Black"],
    stock: 11,
    featured: false,
    isNew: true,
  },
  {
    id: "p-14",
    slug: "heritage-leather-watch",
    name: "Heritage Leather Watch",
    description:
      "A restrained 38mm case on a hand-finished leather strap. Swiss quartz movement, sapphire crystal and a dial that keeps things quiet.",
    price: 899000,
    category: "Accessories",
    gender: "Men",
    images: [
      image("photo-1523170335258-f5ed11844a49"),
      image("photo-1523275335684-37898b6baf30"),
    ],
    availableSizes: ["One Size"],
    availableColors: ["Brown", "Black"],
    stock: 8,
    featured: true,
    isNew: false,
  },
  {
    id: "p-15",
    slug: "acetate-sunglasses",
    name: "Acetate Sunglasses",
    description:
      "A classic angular frame in polished acetate with UV400 lenses. Lightweight, comfortable and quietly confident.",
    price: 259000,
    category: "Accessories",
    gender: "Unisex",
    images: [
      image("photo-1509941943102-10c232535736"),
      image("photo-1572635196237-14b3f281503f"),
    ],
    availableSizes: ["One Size"],
    availableColors: ["Black", "Brown"],
    stock: 25,
    featured: false,
    isNew: true,
  },
  {
    id: "p-16",
    slug: "slim-leather-belt",
    name: "Slim Leather Belt",
    description:
      "A 30mm leather belt with a brushed metal buckle and a clean edge finish. The kind of detail that quietly holds an outfit together.",
    price: 219000,
    category: "Accessories",
    gender: "Men",
    images: [
      image("photo-1611085583191-a3b181a88401"),
      image("photo-1553062407-98eeb64c6a62"),
    ],
    availableSizes: ["S", "M", "L"],
    availableColors: ["Black", "Brown"],
    stock: 19,
    featured: false,
    isNew: false,
  },
];

export const featuredProducts = products.filter((product) => product.featured);

export const getProductBySlug = (slug: string): Product | undefined =>
  products.find((product) => product.slug === slug);

export const getProductById = (id: string): Product | undefined =>
  products.find((product) => product.id === id);
