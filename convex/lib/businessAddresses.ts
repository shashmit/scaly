import { ConvexError } from "convex/values";
type Addresses = { address?: string; billingAddress?: string; shippingAddress?: string; shippingSameAsBilling?: boolean };

export function businessAddresses(business: Addresses) {
  const billingAddress = business.billingAddress ?? business.address ?? "";
  return { billingAddress, shippingAddress: business.shippingSameAsBilling ? billingAddress : business.shippingAddress ?? "" };
}

export function validateBusinessAddresses(value: Addresses) {
  for (const address of [value.address, value.billingAddress, value.shippingAddress]) {
    if (address !== undefined && address.length > 400) throw new ConvexError("Addresses must be at most 400 characters.");
  }
  if (value.address !== undefined && value.billingAddress !== undefined && value.address !== value.billingAddress) {
    throw new ConvexError("Address and billing address must agree.");
  }
}
