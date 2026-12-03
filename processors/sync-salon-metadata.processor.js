const { tenantContext } = require("../libs");
const { salonRepository, salonMetadataRepository } = require("../repository");

const SYNCABLE_FIELDS = [
  "name",
  "slug",
  "email",
  "phone",
  "address",
  "latitude",
  "longitude",
  "owner_name",
  "type",
  "map_link",
  "about",
  "is_onboarded",
  "logo",
  "business_hours",
  "photos",
  "stripe_account_id",
  "allowed_payment_policies",
  "deposit_percentage",
  "storefront_theme_id",
  "is_active",
  "subscription_plan",
  "subscription_status",
  "subscription_expires_at",
  "trial_ends_at",
];

function pickFields(source) {
  if (!source || typeof source !== "object") return {};
  const result = {};
  for (const field of SYNCABLE_FIELDS) {
    if (source[field] !== undefined) {
      result[field] = source[field];
    }
  }
  return result;
}

class SyncSalonMetadataToPublicProcessor {
  getHandlerName() {
    return "SyncSalonMetadataToPublicProcessor";
  }

  async handleEvent({ body }) {
    const payload = body || {};
    const updates = pickFields(payload.data || payload);
    if (Object.keys(updates).length === 0) return;

    if (!payload.salonUuid) {
      throw new Error("SyncSalonMetadataToPublicProcessor: salonUuid is required");
    }

    await salonRepository.update({
      payload: updates,
      criteria: { uuid: payload.salonUuid },
    });
  }
}

class SyncPlatformToSalonMetadataProcessor {
  getHandlerName() {
    return "SyncPlatformToSalonMetadataProcessor";
  }

  async handleEvent({ body }) {
    const payload = body || {};
    const updates = pickFields(payload.data || payload);
    if (Object.keys(updates).length === 0) return;

    let targetSchema = payload.schemaName;
    let targetUuid = payload.salonUuid;

    if (!targetSchema || !targetUuid) {
      const lookup = targetUuid
        ? { uuid: targetUuid }
        : payload.salonId
          ? { id: payload.salonId }
          : null;
      if (!lookup) {
        throw new Error(
          "SyncPlatformToSalonMetadataProcessor: salonUuid, salonId, or schemaName is required",
        );
      }
      const salon = await salonRepository.findOne(lookup);
      if (!salon) return;
      targetSchema = targetSchema || salon.schema_name;
      targetUuid = targetUuid || salon.uuid;
    }

    if (!targetSchema) return;

    await tenantContext.run(targetSchema, async () => {
      const existing = await salonMetadataRepository.findOne({ salon_uuid: targetUuid });
      if (existing) {
        await salonMetadataRepository.update({
          payload: updates,
          criteria: { salon_uuid: targetUuid },
        });
      } else {
        await salonMetadataRepository.create({
          salon_uuid: targetUuid,
          ...updates,
        });
      }
    });
  }
}

module.exports = {
  SyncSalonMetadataToPublicProcessor,
  SyncPlatformToSalonMetadataProcessor,
};
