const router = require("express").Router();
const { salonController, customerController } = require("../controllers");
const { validate } = require("../middlewares/validate.middleware");
const { authCustomerMiddleware, authSalonMiddleware } = require("../middlewares/auth.middleware");
const { resolveTenantBySlugOrUuid } = require("../middlewares/tenant.middleware");
const { getAvailableSlotsSchema } = require("../schema/customer/get-available-slots.schema");
const { getCustomerCartSchema } = require("../schema/customer/get-customer-cart.schema");
const { updateCustomerProfileSchema } = require("../schema/customer/update-customer-profile.schema");
const { lookupCustomerSchema } = require("../schema/customer/lookup-customer.schema");
const { listSalonCustomersSchema } = require("../schema/customer/list-salon-customers.schema");
const { generatePresignedUrlSchema } = require("../schema/upload/generate-presigned-url.schema");

router.get("/", authSalonMiddleware, validate(listSalonCustomersSchema), customerController.listSalonCustomers);
router.get("/lookup", authSalonMiddleware, validate(lookupCustomerSchema), customerController.lookupCustomerByPhone);

router.get("/available-slots", resolveTenantBySlugOrUuid, validate(getAvailableSlotsSchema), salonController.getAvailableSlots);
router.post("/upload/presigned-url", authCustomerMiddleware, validate(generatePresignedUrlSchema), customerController.generateCustomerPresignedUrl);
router.patch("/profile", authCustomerMiddleware, validate(updateCustomerProfileSchema), customerController.updateCustomerProfile);
router.get("/:uuid/cart", resolveTenantBySlugOrUuid, validate(getCustomerCartSchema), customerController.getCustomerCart);

module.exports = router;
