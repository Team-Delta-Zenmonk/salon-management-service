"use strict";
const { Model } = require("sequelize");

module.exports = (sequelize, DataTypes) => {
  class OutboxMessage extends Model {
    static isTenantModel = false;
    markAsSent() {
      this.status = "sent";
      this.sent_at = new Date();
    }

    getBody() {
      return this.body;
    }

    getProperties() {
      return {
        messageId: this.message_id,
        type: this.type,
        headers: {
          type: this.type,
          ...(this.headers || {}),
        },
        ...(this.properties || {}),
      };
    }
  }

  OutboxMessage.init(
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
        allowNull: false,
      },
      message_id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        allowNull: false,
        unique: true,
      },
      type: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      exchange_type: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: "topic",
      },
      routing_key: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      properties: {
        type: DataTypes.JSONB,
        allowNull: true,
      },
      headers: {
        type: DataTypes.JSONB,
        allowNull: true,
      },
      body: {
        type: DataTypes.JSONB,
        allowNull: false,
      },
      status: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: "pending",
      },
      sent_at: {
        type: DataTypes.DATE,
        allowNull: true,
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
      modelName: "OutboxMessage",
      tableName: "outbox_messages",
      timestamps: true,
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  );

  return OutboxMessage;
};
