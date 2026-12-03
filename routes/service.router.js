const router = require('express').Router();
const { authMiddleware, subscriptionMiddleware, tenantMiddleware } = require('../middlewares');
const { serviceController } = require('../controllers');
const { validate } = require('../middlewares/validate.middleware');
const { createServiceSchema } = require('../schema/service/create-service.schema');
const { updateServiceSchema } = require('../schema/service/update-service.schema');
const { deleteServiceSchema } = require('../schema/service/delete-service.schema');
const { getServiceSchema } = require('../schema/service/get-service.schema');
const { listSubServicesSchema } = require('../schema/service/list-sub-services.schema');
const { listServiceStaffSchema } = require('../schema/service/list-staff.schema')
const { listServicesSchema } = require('../schema/service/list-services.schema');

const salonOperationalGate = [
  authMiddleware.authSalonMiddleware,
  tenantMiddleware.requireReadyTenantSchema,
  subscriptionMiddleware.subscriptionGateMiddleware,
];

router.get('/', salonOperationalGate, validate(listServicesSchema), serviceController.listServices);
router.post('/', salonOperationalGate, validate(createServiceSchema), serviceController.createService);
router.get('/:uuid/staffs', tenantMiddleware.resolveTenantBySlugOrUuid, validate(listServiceStaffSchema), serviceController.listStaff);
router.get('/:uuid', salonOperationalGate, validate(getServiceSchema), serviceController.getService);
router.get('/:uuid/sub-services', salonOperationalGate, validate(listSubServicesSchema), serviceController.listSubServices);
router.put('/:uuid', salonOperationalGate, validate(updateServiceSchema), serviceController.updateService);
router.delete('/:uuid', salonOperationalGate, validate(deleteServiceSchema), serviceController.deleteService);

module.exports = router;