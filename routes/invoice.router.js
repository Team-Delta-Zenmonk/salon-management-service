const router = require("express").Router();
const jwt = require("jsonwebtoken");
const invoiceController = require("../controllers/invoice.controller");
const { authSalonMiddleware } = require("../middlewares/auth.middleware");
const { resolveTenantBySlugOrUuid } = require("../middlewares/tenant.middleware");
const { salonRepository } = require("../repository");
const tenantContext = require("../libs/tenant-context");

const optionalTenantContext = async (req, res, next) => {
  if (req.headers?.["x-salon-slug"] || req.headers?.["x-salon-uuid"]) {
    return resolveTenantBySlugOrUuid(req, res, next);
  }

  try {
    const customerToken = req.cookies?.customer_jwt;
    if (customerToken) {
      const decoded = jwt.verify(customerToken, process.env.JWT_SECRET);
      if (decoded?.schema_name) {
        return tenantContext.run(decoded.schema_name, () => next());
      }
    }

    const salonToken = req.cookies?.salon_jwt;
    if (salonToken) {
      const decoded = jwt.verify(salonToken, process.env.JWT_SECRET);
      if (decoded?.uuid) {
        const salon = await salonRepository.findOne({ uuid: decoded.uuid });
        if (salon?.schema_name) {
          return tenantContext.run(salon.schema_name, () => next());
        }
      }
    }
  } catch {
  }

  return next();
};

router.get("/", authSalonMiddleware, invoiceController.getInvoices);

router.get("/:invoiceId/download", optionalTenantContext, invoiceController.downloadInvoice);

router.get("/booking/:bookingId/download", optionalTenantContext, (req, res, next) => {
  req.params.invoiceId = req.params.bookingId;
  return invoiceController.downloadInvoice(req, res, next);
});

module.exports = router;
