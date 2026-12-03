"use strict";
const { Model } = require("sequelize");

module.exports = (sequelize, DataTypes) => {
  class InboxMessage extends Model {
    static isTenantModel = false;
  }

  InboxMessage.init(
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
        allowNull: false,
      },
      message_id: {
        type: DataTypes.UUID,
        allowNull: false,
      },
      handler_name: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      created_at: {
        type: DataTypes.DATE,
        allowNull: false,
      },
      updated_at: {
        type: DataTypes.DATE,
        allowNull: false,
      },
    },
    {
      sequelize,
      modelName: "InboxMessage",
      tableName: "inbox_messages",
      timestamps: true,
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  );

  return InboxMessage;
};
