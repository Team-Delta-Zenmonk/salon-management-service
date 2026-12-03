"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("salon_metadata", {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
      salon_uuid: { type: Sequelize.UUID, allowNull: false, unique: true },
      name: { type: Sequelize.STRING, allowNull: false },
      slug: { type: Sequelize.STRING, allowNull: true },
      email: { type: Sequelize.STRING, allowNull: false },
      phone: { type: Sequelize.STRING, allowNull: true },
      address: { type: Sequelize.JSON, allowNull: true },
      latitude: { type: Sequelize.DOUBLE, allowNull: true },
      longitude: { type: Sequelize.DOUBLE, allowNull: true },
      owner_name: { type: Sequelize.STRING, allowNull: true },
      type: { type: Sequelize.STRING(30), allowNull: true },
      map_link: { type: Sequelize.STRING, allowNull: true },
      about: { type: Sequelize.TEXT, allowNull: true },
      is_onboarded: { type: Sequelize.BOOLEAN, defaultValue: false },
      logo: { type: Sequelize.STRING, allowNull: true },
      business_hours: { type: Sequelize.JSON, allowNull: true },
      photos: { type: Sequelize.JSON, allowNull: true },
      stripe_account_id: { type: Sequelize.STRING, allowNull: true },
      allowed_payment_policies: { type: Sequelize.JSON, allowNull: false, defaultValue: ["pay_at_venue"] },
      deposit_percentage: { type: Sequelize.INTEGER, allowNull: true },
      storefront_theme_id: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 1 },
      is_active: { type: Sequelize.BOOLEAN, defaultValue: true, allowNull: false },
      subscription_plan: { type: Sequelize.STRING, defaultValue: "trial", allowNull: false },
      subscription_status: { type: Sequelize.STRING(30), defaultValue: "trial", allowNull: false },
      subscription_expires_at: { type: Sequelize.DATE, allowNull: true },
      trial_ends_at: { type: Sequelize.DATE, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal("CURRENT_TIMESTAMP") },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal("CURRENT_TIMESTAMP") },
      deleted_at: { type: Sequelize.DATE, allowNull: true },
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable("salon_metadata");
  },
};

