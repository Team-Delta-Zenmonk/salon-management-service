"use strict";

const crypto = require("crypto");
const { provisionTenantSchema } = require("../../libs/tenant-migrator");

module.exports = {
  async up(queryInterface, Sequelize) {
    const salons = await queryInterface.sequelize.query(
      `SELECT * FROM public.salons WHERE schema_name IS NULL AND deleted_at IS NULL`,
      { type: Sequelize.QueryTypes.SELECT },
    );

    if (!salons || salons.length === 0) {
      return;
    }

    const now = new Date();

    for (const salon of salons) {
      const schemaName = `tenant_${String(salon.uuid).replace(/-/g, "").slice(0, 16)}`;

      await queryInterface.sequelize.query(
        `UPDATE public.salons SET schema_name = :schemaName, schema_status = 'pending' WHERE id = :id`,
        { replacements: { schemaName, id: salon.id } },
      );

      await provisionTenantSchema(schemaName);

      await queryInterface.sequelize.query(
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

      await queryInterface.sequelize.query(
        `UPDATE public.salons SET schema_status = 'success' WHERE id = :id`,
        { replacements: { id: salon.id } },
      );

      await queryInterface.bulkInsert("tenant_migrations", [
        {
          uuid: crypto.randomUUID(),
          salon_id: salon.id,
          schema_name: schemaName,
          status: "success",
          migrated_at: now,
          created_at: now,
          updated_at: now,
        },
      ]);
    }
  },

  async down() {},
};

