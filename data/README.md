# Canadian shopping dictionaries

These files are bundled with the app. They provide offline suggestions for shopping in Canada. Availability varies by retailer, province and date. The list includes international brands sold in Canada and is not a country-of-origin guide.

- `brands.json` contains display names and optional aliases. Aliases include common names and possible receipt abbreviations. They are suggestions, not an official list of checkout codes.
- `products.json` contains English and French descriptions plus selected abbreviations. Confirm inferred matches before applying them. Ambiguous translations such as “raisins” need context.
- `stores.json` contains retailer names, header variants and examples of house brands. The scanner can use these links to distinguish conflicting abbreviations.
- `receiptLabels.json` maps complete checkout descriptions to products within one retailer. A named entry can be preselected. Omit `name` for ambiguous labels that need a shopper’s correction. Include a brand or category only when the description supports it. The Metro mappings are inferred from sample descriptions and can vary by store.

The product catalog on the device supplies additional names and brands. Confirmed receipt labels are stored separately on that device, with retailer context when available. Skipped lines do not teach the matcher. The bundled files remain unchanged.

## Reference material

Retailer brand information was spot-checked against [Loblaw](https://www.loblaw.ca/en/who-we-are/), [Sobeys](https://corporate.sobeys.com/our-brands), [Metro](https://www.metro.ca/en/our-products-private-brands), [Walmart Canada](https://www.walmartcanada.ca/news/2024/04/15/walmart-brands--walmart-canada-s-secret-recipe-for-snack-success), [Costco Canada](https://www.costco.ca/f/-/about-us), [Save-On-Foods](https://www.saveonfoods.com/sm/planning/rsid/902/western-family), [Co-op](https://www.food.crs/more/brands) and [Giant Tiger](https://www.gianttiger.com/products/giant-value-white-bread-675g-1). These sources are examples, not verification of every entry or abbreviation.

## Updating the files

Use the existing display name when linking a retailer to a brand. Place alternative spellings on the same entry. Run `npm test` to check for duplicate keys, missing links and matching regressions. Keep personal receipts and purchase history out of these files.
