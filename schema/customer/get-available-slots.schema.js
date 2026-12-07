const { z } = require("zod");

const slotItemSchema = z.object({
  service_uuid: z.uuid(),
  staff_uuid: z.uuid().optional().nullable().or(z.literal("")),
});

exports.getAvailableSlotsSchema = z.object({
  query: z.object({
    items: z.preprocess((val) => {
      if (typeof val === "string") {
        try {
          return JSON.parse(val);
        } catch {
          return val;
        }
      }
      return val;
    }, z.array(slotItemSchema).min(1)),
    start_date: z.coerce.date(),
    days: z.coerce.number(),
  }),
});
