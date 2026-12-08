const { z } = require("zod");

const loginCustomerSchema = z.object({
  body: z.object({
    token: z
      .string({
        required_error: "Token is required",
        invalid_type_error: "Token must be a string",
      })
      .min(1, "Token cannot be empty"),
    name: z.string().trim().max(255).optional(),
    email: z.string().trim().email("Invalid email").optional(),
    salon_uuid: z.string().optional(),
  }),
});

module.exports = { loginCustomerSchema };
