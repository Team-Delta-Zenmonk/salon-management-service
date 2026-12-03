"use strict";
const { Model } = require("sequelize");
const {
  SalonType,
  RegisteredBy,
  SubscriptionPlan,
  SubscriptionStatus,
} = require("./salon-types");
const { HolidayType } = require("../holiday/holiday-types");

module.exports = (sequelize, DataTypes) => {
  class Salon extends Model {
    static isTenantModel = false;
    static associate(models) {
      this.belongsTo(models.StorefrontTheme, {
        foreignKey: "storefront_theme_id",
        as: "storefrontTheme",
      });
      if (models.SalonSubscription) {
        this.hasMany(models.SalonSubscription, {
          foreignKey: "salon_id",
          as: "subscriptions",
        });
      }
      if (models.SalonTheme) {
        this.hasMany(models.SalonTheme, {
          foreignKey: "salon_id",
          as: "salonThemes",
        });
      }
      if (models.PlatformInvoice) {
        this.hasMany(models.PlatformInvoice, {
          foreignKey: "salon_id",
          as: "platformInvoices",
        });
      }
      if (models.TenantMigration) {
        this.hasMany(models.TenantMigration, {
          foreignKey: "salon_id",
          as: "tenantMigrations",
        });
      }
    }
  }
  Salon.init(
    {
      id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        primaryKey: true,
        autoIncrement: true,
      },
      uuid: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        unique: true,
        allowNull: false,
      },
      name: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      phone: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      email: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      password: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      address: {
        type: DataTypes.JSON,
        allowNull: true,
      },
      latitude: {
        type: DataTypes.DOUBLE,
        allowNull: true,
      },
      longitude: {
        type: DataTypes.DOUBLE,
        allowNull: true,
      },
      owner_name: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      type: {
        type: DataTypes.ENUM(SalonType.getValues()),
        allowNull: true,
      },
      map_link: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      about: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      is_onboarded: {
        type: DataTypes.BOOLEAN,
        defaultValue: false,
      },
      logo: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      reset_password_token: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      reset_token_expiry: {
        type: DataTypes.DATE,
        allowNull: true,
      },
      business_hours: {
        type: DataTypes.JSON,
        allowNull: true,
      },
      photos: {
        type: DataTypes.JSON,
        allowNull: true,
      },
      stripe_account_id: {
        type: DataTypes.STRING,
        allowNull: true,
        unique: true,
      },
      allowed_payment_policies: {
        type: DataTypes.JSON,
        allowNull: false,
        defaultValue: ["pay_at_venue"],
      },
      deposit_percentage: {
        type: DataTypes.INTEGER,
        allowNull: true,
      },
      slug: {
        type: DataTypes.STRING,
        allowNull: true,
        unique: true,
      },
      storefront_theme_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 1,
      },
      is_active: {
        type: DataTypes.BOOLEAN,
        defaultValue: true,
        allowNull: false,
      },
      registered_by: {
        type: DataTypes.ENUM(RegisteredBy.getValues()),
        defaultValue: RegisteredBy.ENUM.SELF,
        allowNull: false,
      },
      trial_ends_at: {
        type: DataTypes.DATE,
        allowNull: true,
      },
      subscription_plan: {
        type: DataTypes.STRING,
        defaultValue: "trial",
        allowNull: false,
      },
      subscription_status: {
        type: DataTypes.ENUM(SubscriptionStatus.getValues()),
        defaultValue: SubscriptionStatus.ENUM.TRIAL,
        allowNull: false,
      },
      subscription_expires_at: {
        type: DataTypes.DATE,
        allowNull: true,
      },
      schema_name: {
        type: DataTypes.STRING(64),
        allowNull: true,
        unique: true,
      },
      schema_status: {
        type: DataTypes.ENUM("pending", "success", "failed"),
        allowNull: false,
        defaultValue: "pending",
      },
      created_at: {
        type: DataTypes.DATE,
        allowNull: false,
      },
      updated_at: {
        type: DataTypes.DATE,
        allowNull: false,
      },
      deleted_at: {
        type: DataTypes.DATE,
      },
    },
    {
      sequelize,
      modelName: "Salon",
      tableName: "salons",
      paranoid: true,
      timestamps: true,
      createdAt: "created_at",
      updatedAt: "updated_at",
      deletedAt: "deleted_at",
      defaultScope: {
        attributes: { exclude: ["password"] },
      },
      scopes: {
        withPassword: {
          attributes: { include: ["password"] },
        },
      },
    },
  );
  return Salon;
};
