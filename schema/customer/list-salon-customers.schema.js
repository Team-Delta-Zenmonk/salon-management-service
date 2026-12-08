const { z } = require("zod");

exports.listSalonCustomersSchema = z.object({
  query: z
    .object({
      page: z.coerce.number().int().min(1).default(1).optional(),
      limit: z.coerce.number().int().min(1).default(10).optional(),
      search: z.string().trim().max(100).optional(),
      is_verified: z
        .preprocess((val) => {
          if (val === "true" || val === true) return true;
          if (val === "false" || val === false) return false;
          return undefined;
        }, z.boolean().optional())
        .optional(),
      sort_by: z.enum(["latest", "oldest", "most_bookings"]).default("latest").optional(),
    })
    .optional(),
});

