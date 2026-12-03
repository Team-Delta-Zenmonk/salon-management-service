"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("outbox_messages", {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
        allowNull: false,
      },
      message_id: {
        type: Sequelize.UUID,
        allowNull: false,
        unique: true,
      },
      type: {
        type: Sequelize.STRING,
        allowNull: false,
      },
      exchange_type: {
        type: Sequelize.STRING,
        allowNull: false,
        defaultValue: "topic",
      },
      routing_key: {
        type: Sequelize.STRING,
        allowNull: true,
      },
      properties: {
        type: Sequelize.JSONB,
        allowNull: true,
      },
      headers: {
        type: Sequelize.JSONB,
        allowNull: true,
      },
      body: {
        type: Sequelize.JSONB,
        allowNull: false,
      },
      status: {
        type: Sequelize.STRING,
        allowNull: false,
        defaultValue: "pending",
      },
      sent_at: {
        type: Sequelize.DATE,
        allowNull: true,
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
      },
      updated_at: {
        type: Sequelize.DATE,
        allowNull: false,
      },
    });

    await queryInterface.addIndex("outbox_messages", ["status", "id"], {
      name: "idx_outbox_messages_status_id",
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable("outbox_messages");
  },
};
