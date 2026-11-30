/** Shared schema options so every API response has a stable `id` field. */
export const baseSchemaOptions = {
  timestamps: true,
  versionKey: false,
  toJSON: {
    virtuals: true,
    transform(_doc, ret) {
      // Keep `_id` for consistency with `.lean()` reads, and expose `id` too.
      ret.id = String(ret._id);
      return ret;
    },
  },
};

/** Reusable shipping-address sub-schema for sample requests and orders. */
export const shippingAddressSchema = {
  recipient: { type: String, trim: true, maxlength: 200 },
  line1: { type: String, trim: true, maxlength: 300 },
  line2: { type: String, trim: true, maxlength: 300 },
  city: { type: String, trim: true, maxlength: 120 },
  state: { type: String, trim: true, maxlength: 120 },
  postalCode: { type: String, trim: true, maxlength: 40 },
  country: { type: String, trim: true, uppercase: true, maxlength: 2 },
  phone: { type: String, trim: true, maxlength: 40 },
};
