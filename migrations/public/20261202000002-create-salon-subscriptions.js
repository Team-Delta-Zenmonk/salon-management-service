"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    const planDesc = await queryInterface.describeTable("subscription_plans");
    if (!planDesc.is_custom) {
      await queryInterface.addColumn("subscription_plans", "is_custom", {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }

    await queryInterface.createTable("salon_subscriptions", {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
      uuid: { type: Sequelize.UUID, defaultValue: Sequelize.UUIDV4, allowNull: false, unique: true },
      salon_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: "salons", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      plan_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: "subscription_plans", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      },
      plan_name: { type: Sequelize.STRING, allowNull: false, defaultValue: "trial" },
      status: {
        type: Sequelize.ENUM("trial", "active", "expired", "cancelled"),
        allowNull: false,
        defaultValue: "trial",
      },
      amount: { type: Sequelize.DECIMAL(10, 2), allowNull: false, defaultValue: 0 },
      currency: { type: Sequelize.STRING(3), allowNull: false, defaultValue: "INR" },
      started_at: { type: Sequelize.DATE, allowNull: true },
      expires_at: { type: Sequelize.DATE, allowNull: true },
      trial_ends_at: { type: Sequelize.DATE, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal("CURRENT_TIMESTAMP") },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal("CURRENT_TIMESTAMP") },
      deleted_at: { type: Sequelize.DATE, allowNull: true },
    });

    await queryInterface.addIndex("salon_subscriptions", ["salon_id"], {
      name: "salon_subscriptions_salon_id_idx",
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable("salon_subscriptions");
    await queryInterface.sequelize
      .query('DROP TYPE IF EXISTS "enum_salon_subscriptions_status" CASCADE;')
      .catch(() => {});

    const planDesc = await queryInterface.describeTable("subscription_plans");
    if (planDesc.is_custom) {
      await queryInterface.removeColumn("subscription_plans", "is_custom");
    }
  },
};

