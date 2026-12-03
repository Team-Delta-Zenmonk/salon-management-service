const router = require("express").Router();
const { storefrontController, salonController } = require("../controllers");
const { resolveTenantBySlugOrUuid } = require("../middlewares/tenant.middleware");

router.get("/:slug/profile", resolveTenantBySlugOrUuid, storefrontController.getStorefrontProfile);
router.get("/:slug/services", resolveTenantBySlugOrUuid, storefrontController.getStorefrontServices);
router.get("/:slug/services/:serviceUuid/sub-services", resolveTenantBySlugOrUuid, storefrontController.getStorefrontSubServices);
router.get("/:slug/services/:serviceUuid/staffs", resolveTenantBySlugOrUuid, storefrontController.getStorefrontServiceStaff);
router.get("/:slug/services/:serviceUuid/staff", resolveTenantBySlugOrUuid, storefrontController.getStorefrontServiceStaff);
router.get("/:slug/staff", resolveTenantBySlugOrUuid, storefrontController.getStorefrontStaff);
router.get("/:slug/slots", resolveTenantBySlugOrUuid, salonController.getAvailableSlots);

module.exports = router;
