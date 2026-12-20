# Raw SQL database objects

These objects are not represented in `backend/prisma/schema.prisma` and live in
`backend/prisma/migrations/*/migration.sql`. **Review every future migration**
to ensure they are not dropped or silently altered.

## Unique indexes

| Object | Table | Definition | Purpose |
|---|---|---|---|
| `users_email_lower_key` | `users` | `CREATE UNIQUE INDEX ... ON users (lower(email))` | Reject duplicate emails differing only by case. Complements `users_email_key` (`@unique` in Prisma) used for canonical lowercase lookups. Application still normalizes `email` to lowercase before writes. |
| `user_addresses_one_default_key` | `user_addresses` | `CREATE UNIQUE INDEX ... ON user_addresses ("userId") WHERE "isDefault"` | At most one default address per user. Partial index — Prisma cannot model it. |

## CHECK constraints

| Table | Constraint | Rule |
|---|---|---|
| `products` | `products_price_non_negative` | `price >= 0` |
| `products` | `products_compare_at_price_non_negative` | `compareAtPrice IS NULL OR compareAtPrice >= 0` |
| `product_variants` | `product_variants_stock_non_negative` | `stock >= 0` |
| `order_items` | `order_items_quantity_positive` | `quantity > 0` |
| `order_items` | `order_items_unit_price_non_negative` | `unitPrice >= 0` |
| `order_items` | `order_items_line_total_non_negative` | `lineTotal >= 0` |
| `order_items` | `order_items_line_total_matches` | `lineTotal = unitPrice * quantity` |
| `orders` | `orders_subtotal_non_negative` | `subtotal >= 0` |
| `orders` | `orders_shipping_fee_non_negative` | `shippingFee >= 0` |
| `orders` | `orders_total_non_negative` | `total >= 0` |
| `orders` | `orders_total_matches` | `total = subtotal + shippingFee` — remove/replace when discounts or other fee components are introduced |
| `payments` | `payments_amount_non_negative` | `amount >= 0` |

## Migration checklist

- [ ] Read the generated `migration.sql` before applying.
- [ ] Confirm the objects above still exist or were intentionally replaced.
- [ ] Never run `prisma db push`, `prisma migrate reset`, or `prisma migrate deploy` against production.
- [ ] Migrations run only against the Neon `dev` branch using `DIRECT_URL` / `SHADOW_DATABASE_URL`.
