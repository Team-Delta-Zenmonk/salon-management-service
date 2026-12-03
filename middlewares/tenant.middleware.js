const { salonRepository } = require("../repository");
const tenantContext = require("../libs/tenant-context");
const { BAD_REQUEST, FORBIDDEN, NOT_FOUND } = require("../libs/constants");

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

exports.resolveTenantBySlugOrUuid = async (req, res, next) => {
  try {
    const rawSlug = req.params?.slug || req.headers?.["x-salon-slug"];
    const rawSalonUuid = req.headers?.["x-salon-uuid"];

    const isSlugUuid = rawSlug && UUID_REGEX.test(String(rawSlug).trim());
    const slug = isSlugUuid ? null : rawSlug;
    const salonUuid = isSlugUuid ? rawSlug : rawSalonUuid;

    let salon = null;
    if (slug) {
      salon = await salonRepository.findOne({ slug: String(slug).toLowerCase().trim() });
    } else if (salonUuid) {
      salon = await salonRepository.findOne({ uuid: String(salonUuid).trim() });
    } else {
      return res.status(BAD_REQUEST).json({
        code: "TENANT_IDENTIFIER_REQUIRED",
        error: "Salon slug or salon_uuid is required",
      });
    }

    if (!salon) {
      return res.status(NOT_FOUND).json({ error: "Salon not found" });
    }

    if (salon.schema_status !== "success" || !salon.schema_name) {
      return res.status(FORBIDDEN).json({
        code: "SCHEMA_NOT_READY",
        schema_status: salon.schema_status,
        error: "Salon workspace is not ready yet",
      });
    }

    req.salon = salon;
    return tenantContext.run(salon.schema_name, () => next());
  } catch (err) {
    return next(err);
  }
};

exports.requireReadyTenantSchema = (req, res, next) => {
  const salon = req.salon;
  if (!salon || salon.schema_status !== "success" || !salon.schema_name) {
    return res.status(FORBIDDEN).json({
      code: "SCHEMA_NOT_READY",
      schema_status: salon?.schema_status || "pending",
      error: "Salon workspace provisioning is not complete yet.",
    });
  }
  return next();
};

