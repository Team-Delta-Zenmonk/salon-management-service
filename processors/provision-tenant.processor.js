const { sequelize } = require("../config/db/db-connection");
const { tenantContext } = require("../libs");
const { salonRepository, tenantMigrationRepository } = require("../repository");
const { provisionTenantSchema, dropTenantSchema } = require("../libs/tenant-migrator");
const mailService = require("../services/mail.service");
const notificationService = require("../services/notification.service");
const { buildSalonLiveEmailHtml } = require("../templates");

class ProvisionTenantProcessor {
  getHandlerName() {
    return "ProvisionTenantProcessor";
  }

  async handleEvent({ body }) {
    const { salonId, schemaName } = body || {};
    if (!salonId || !schemaName) {
      throw new Error("ProvisionTenantProcessor: salonId and schemaName are required");
    }

    const salon = await salonRepository.findOne({ id: salonId });
    if (!salon) {
      throw new Error(`ProvisionTenantProcessor: Salon #${salonId} not found`);
    }

    try {
      await provisionTenantSchema(schemaName);

      await sequelize.query(
        `
        INSERT INTO "${schemaName}"."salon_metadata" (
          salon_uuid, name, slug, email, phone, address, latitude, longitude,
          owner_name, type, map_link, about, is_onboarded, logo, business_hours,
          photos, stripe_account_id, allowed_payment_policies, deposit_percentage,
          storefront_theme_id, is_active, subscription_plan, subscription_status,
          subscription_expires_at, trial_ends_at
        )
        VALUES (
          :salon_uuid, :name, :slug, :email, :phone, :address::json, :latitude, :longitude,
          :owner_name, :type, :map_link, :about, :is_onboarded, :logo, :business_hours::json,
          :photos::json, :stripe_account_id, :allowed_payment_policies::json, :deposit_percentage,
          :storefront_theme_id, :is_active, :subscription_plan, :subscription_status,
          :subscription_expires_at, :trial_ends_at
        )
        ON CONFLICT ("salon_uuid") DO NOTHING
        `,
        {
          replacements: {
            salon_uuid: salon.uuid,
            name: salon.name,
            slug: salon.slug || null,
            email: salon.email,
            phone: salon.phone || null,
            address: salon.address ? JSON.stringify(salon.address) : null,
            latitude: salon.latitude ?? null,
            longitude: salon.longitude ?? null,
            owner_name: salon.owner_name || null,
            type: salon.type || null,
            map_link: salon.map_link || null,
            about: salon.about || null,
            is_onboarded: Boolean(salon.is_onboarded),
            logo: salon.logo || null,
            business_hours: salon.business_hours ? JSON.stringify(salon.business_hours) : null,
            photos: salon.photos ? JSON.stringify(salon.photos) : null,
            stripe_account_id: salon.stripe_account_id || null,
            allowed_payment_policies: JSON.stringify(salon.allowed_payment_policies || ["pay_at_venue"]),
            deposit_percentage: salon.deposit_percentage ?? null,
            storefront_theme_id: salon.storefront_theme_id || 1,
            is_active: salon.is_active !== false,
            subscription_plan: salon.subscription_plan || "trial",
            subscription_status: salon.subscription_status || "trial",
            subscription_expires_at: salon.subscription_expires_at || null,
            trial_ends_at: salon.trial_ends_at || null,
          },
        },
      );

      await salonRepository.update({
        payload: { schema_status: "success" },
        criteria: { id: salon.id },
      });

      await tenantMigrationRepository.create({
        salon_id: salon.id,
        schema_name: schemaName,
        status: "success",
        migrated_at: new Date(),
      });

      await tenantContext
        .run(schemaName, () =>
          notificationService.sendNotification({
            salonId: salon.id,
            type: "SALON_ONBOARDED",
            title: "Storefront is Live!",
            message:
              "Congratulations! Your salon onboarding is complete, to access the storefront please check your mail inbox.",
            data: {
              salon_uuid: salon.uuid,
              slug: salon.slug,
            },
          }),
        )
        .catch((err) => console.error("[ProvisionTenantProcessor] Notification error:", err.message));

      const liveHtml = buildSalonLiveEmailHtml({
        ownerName: salon.owner_name || salon.name || "Salon Owner",
        salonName: salon.name || "Your Salon",
        dashboardUrl: `${process.env.FRONTEND_URL}/owner/dashboard`,
        email: salon.email,
      });

      mailService
        .sendMailToUser(
          salon.email,
          `Welcome to ${process.env.BRAND_NAME || "ZenMonk"} — Your Account is Ready!`,
          "Your account is ready. You can login now.",
          liveHtml,
        )
        .catch((err) => console.error("[ProvisionTenantProcessor] Welcome email error:", err.message));
    } catch (err) {
      await dropTenantSchema(schemaName).catch(() => {});

      await salonRepository.update({
        payload: { schema_status: "failed" },
        criteria: { id: salon.id },
      });

      await tenantMigrationRepository.create({
        salon_id: salon.id,
        schema_name: schemaName,
        status: "failed",
        error_message: err?.message || String(err),
        error_stack: err?.stack || null,
      });

      throw err;
    }
  }
}

module.exports = ProvisionTenantProcessor;

