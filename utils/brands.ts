// Retain the original placeholder in storage and shared files so older catalogs still match.
export const brandLabel = (brand?: string) => !brand || brand === 'no-brand' ? 'Generic' : brand;
