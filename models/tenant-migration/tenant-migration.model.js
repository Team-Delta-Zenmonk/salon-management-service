"use strict";
const { Model } = require("sequelize");

module.exports = (sequelize, DataTypes) => {
  class TenantMigration extends Model {
    static isTenantModel = false;

    static associate(models) {
      this.belongsTo(models.Salon, {
        foreignKey: "salon_id",
        as: "salon",
      });
    }
  }

  TenantMigration.init(
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
      uuid: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, allowNull: false, unique: true },
      salon_id: { type: DataTypes.INTEGER, allowNull: false },
      schema_name: { type: DataTypes.STRING(64), allowNull: false },
      status: {
        type: DataTypes.ENUM("pending", "success", "failed"),
        allowNull: false,
        defaultValue: "pending",
      },
      error_message: { type: DataTypes.TEXT, allowNull: true },
      error_stack: { type: DataTypes.TEXT, allowNull: true },
      migrated_at: { type: DataTypes.DATE, allowNull: true },
      created_at: { type: DataTypes.DATE, allowNull: false },
      updated_at: { type: DataTypes.DATE, allowNull: false },
    },
    {
      sequelize,
      modelName: "TenantMigration",
      tableName: "tenant_migrations",
      schema: "public",
      timestamps: true,
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  );

  return TenantMigration;
};

