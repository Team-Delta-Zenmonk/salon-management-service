"use strict";
const { Model } = require("sequelize");

module.exports = (sequelize, DataTypes) => {
  class PlatformInvoice extends Model {
    static isTenantModel = false;

    static associate(models) {
      this.belongsTo(models.Salon, {
        foreignKey: "salon_id",
        as: "salon",
      });
      this.belongsTo(models.SalonSubscription, {
        foreignKey: "subscription_id",
        as: "subscription",
      });
      this.belongsTo(models.StorefrontTheme, {
        foreignKey: "theme_id",
        as: "theme",
      });
    }
  }

  PlatformInvoice.init(
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
      uuid: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, allowNull: false, unique: true },
      invoice_number: { type: DataTypes.STRING(100), allowNull: false, unique: true },
      invoice_type: {
        type: DataTypes.ENUM("SUBSCRIPTION", "THEME"),
        allowNull: false,
        defaultValue: "SUBSCRIPTION",
      },
      salon_id: { type: DataTypes.INTEGER, allowNull: false },
      subscription_id: { type: DataTypes.INTEGER, allowNull: true },
      theme_id: { type: DataTypes.INTEGER, allowNull: true },
      grand_total: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
      amount_paid: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 0.0 },
      balance_due: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 0.0 },
      currency: { type: DataTypes.STRING(3), allowNull: false, defaultValue: "INR" },
      payment_status: { type: DataTypes.STRING(50), allowNull: false, defaultValue: "PENDING" },
      payment_method: { type: DataTypes.STRING(50), allowNull: true },
      payment_details: { type: DataTypes.JSON, allowNull: true },
      transaction_id: { type: DataTypes.STRING, allowNull: true },
      stripe_payment_intent_id: { type: DataTypes.STRING, allowNull: true },
      stripe_client_secret: { type: DataTypes.STRING, allowNull: true },
      metadata: { type: DataTypes.JSON, allowNull: true },
      issued_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
      due_date: { type: DataTypes.DATE, allowNull: true },
      invoice_url: { type: DataTypes.STRING(500), allowNull: true },
      created_at: { type: DataTypes.DATE, allowNull: false },
      updated_at: { type: DataTypes.DATE, allowNull: false },
      deleted_at: { type: DataTypes.DATE, allowNull: true },
    },
    {
      sequelize,
      modelName: "PlatformInvoice",
      tableName: "platform_invoices",
      schema: "public",
      paranoid: true,
      timestamps: true,
      createdAt: "created_at",
      updatedAt: "updated_at",
      deletedAt: "deleted_at",
    },
  );

  return PlatformInvoice;
};

