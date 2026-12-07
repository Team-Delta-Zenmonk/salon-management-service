const { staffController } = require("../controllers");
const { authMiddleware, subscriptionMiddleware, tenantMiddleware } = require('../middlewares');
const { validate } = require("../middlewares/validate.middleware");
const { createStaffSchema } = require("../schema/staff/create-staff.schema");
const { getStaffSchema } = require("../schema/staff/get-staff.schema");
const { listStaffServicesSchema } = require("../schema/staff/list-staff-services.schema");
const { removeStaffSchema } = require("../schema/staff/remove-staff.schema");
const { updateStaffSchema } = require("../schema/staff/update-staff.schema");
const router = require("express").Router();

const salonOperationalGate = [
  authMiddleware.authSalonMiddleware,
  tenantMiddleware.requireReadyTenantSchema,
  subscriptionMiddleware.subscriptionGateMiddleware,
];

router.post("/", salonOperationalGate, validate(createStaffSchema), staffController.create);
router.put("/:uuid", salonOperationalGate, validate(updateStaffSchema), staffController.update);
router.get("/", salonOperationalGate, staffController.list);
router.get('/:uuid/services', salonOperationalGate, validate(listStaffServicesSchema), staffController.listServices);
router.get("/:uuid", tenantMiddleware.resolveTenantBySlugOrUuid, validate(getStaffSchema), staffController.get);
router.delete("/:uuid", salonOperationalGate, validate(removeStaffSchema), staffController.remove);

module.exports = router;
