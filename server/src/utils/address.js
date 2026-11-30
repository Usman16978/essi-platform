export function hasCompleteAddress(address) {
  return Boolean(address?.line1 && address?.city && address?.postalCode && address?.country);
}
