const { z } = require("zod");
const { isValidInternationalPhone } = require("../../utils/phone.util");

exports.lookupCustomerSchema = z.object({
  query: z.object({
    phone: z
      .string({ required_error: "Phone number is required" })
      .trim()
      .min(1, "Phone number is required")
      .refine((val) => isValidInternationalPhone(val), "Invalid international phone number"),
  }),
});

