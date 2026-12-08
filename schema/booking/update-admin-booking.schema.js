const { default: z } = require("zod");
const { PaymentPolicy } = require("../../models/salon/salon-types");
const { isValidInternationalPhone } = require("../../utils/phone.util");

exports.updateAdminBookingSchema = z.object({
  body: z.object({
    admin_booking: z
      .object({
        name: z.string().optional(),
        phone: z
          .string()
          .trim()
          .refine((val) => !val || isValidInternationalPhone(val), "Invalid international phone number")
          .nullable()
          .optional()
          .or(z.literal("")),
      })
      .optional(),
    customer_id: z.number().optional().nullable(),
    booking_start_time: z.coerce.date().optional(),
    booking_date: z.coerce.date().optional(),
    status: z.enum(["pending", "confirmed", "completed", "cancelled", "expired"]).optional(),
    payment_policy: z.enum(Object.values(PaymentPolicy.ENUM)).optional(),
    payment_preference: z.enum(Object.values(PaymentPolicy.ENUM)).optional(),
    payment_status: z.string().optional(),
    payment_method: z.string().optional(),
    is_walk_in: z.boolean().optional(),
    services: z
      .array(
        z.object({
          service_id: z.number(),
          staff_id: z.number({ message: "Staff is required" }).int().positive({ message: "Staff is required" }),
          sequence: z.number().optional(),
        }),
      )
      .optional(),
  }),
});
