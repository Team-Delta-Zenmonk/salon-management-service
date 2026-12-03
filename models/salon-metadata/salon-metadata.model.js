"use strict";
const { Model } = require("sequelize");

module.exports = (sequelize, DataTypes) => {
  class SalonMetadata extends Model {
    static isTenantModel = true;

    static associate() {}
  }

  SalonMetadata.init(
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
      salon_uuid: { type: DataTypes.UUID, allowNull: false, unique: true },
      name: { type: DataTypes.STRING, allowNull: false },
      slug: { type: DataTypes.STRING, allowNull: true },
      email: { type: DataTypes.STRING, allowNull: false },
      phone: { type: DataTypes.STRING, allowNull: true },
      address: { type: DataTypes.JSON, allowNull: true },
      latitude: { type: DataTypes.DOUBLE, allowNull: true },
      longitude: { type: DataTypes.DOUBLE, allowNull: true },
      owner_name: { type: DataTypes.STRING, allowNull: true },
      type: { type: DataTypes.STRING(30), allowNull: true },
      map_link: { type: DataTypes.STRING, allowNull: true },
      about: { type: DataTypes.TEXT, allowNull: true },
      is_onboarded: { type: DataTypes.BOOLEAN, defaultValue: false },
      logo: { type: DataTypes.STRING, allowNull: true },
      business_hours: { type: DataTypes.JSON, allowNull: true },
      photos: { type: DataTypes.JSON, allowNull: true },
      stripe_account_id: { type: DataTypes.STRING, allowNull: true },
      allowed_payment_policies: { type: DataTypes.JSON, allowNull: false, defaultValue: ["pay_at_venue"] },
      deposit_percentage: { type: DataTypes.INTEGER, allowNull: true },
      storefront_theme_id: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
      is_active: { type: DataTypes.BOOLEAN, defaultValue: true, allowNull: false },
      subscription_plan: { type: DataTypes.STRING, defaultValue: "trial", allowNull: false },
      subscription_status: { type: DataTypes.STRING(30), defaultValue: "trial", allowNull: false },
      subscription_expires_at: { type: DataTypes.DATE, allowNull: true },
      trial_ends_at: { type: DataTypes.DATE, allowNull: true },
      created_at: { type: DataTypes.DATE, allowNull: false },
      updated_at: { type: DataTypes.DATE, allowNull: false },
      deleted_at: { type: DataTypes.DATE, allowNull: true },
    },
    {
      sequelize,
      modelName: "SalonMetadata",
      tableName: "salon_metadata",
      paranoid: true,
      timestamps: true,
      createdAt: "created_at",
      updatedAt: "updated_at",
      deletedAt: "deleted_at",
    },
  );

  return SalonMetadata;
};

