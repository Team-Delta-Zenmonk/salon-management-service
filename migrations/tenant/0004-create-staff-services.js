"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("staff_services", {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
      uuid: { type: Sequelize.UUID, defaultValue: Sequelize.UUIDV4, allowNull: false, unique: true },
      service_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: "services", key: "id" },
        onDelete: "CASCADE",
        onUpdate: "CASCADE",
      },
      staff_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: "staffs", key: "id" },
        onDelete: "CASCADE",
        onUpdate: "CASCADE",
      },
      duration: { type: Sequelize.INTEGER, allowNull: false },
      price_type: { type: Sequelize.STRING(20), allowNull: false },
      price: { type: Sequelize.DECIMAL(10, 2), allowNull: true },
      created_at: { allowNull: false, type: Sequelize.DATE, defaultValue: Sequelize.literal("CURRENT_TIMESTAMP") },
      updated_at: { allowNull: false, type: Sequelize.DATE, defaultValue: Sequelize.literal("CURRENT_TIMESTAMP") },
      deleted_at: { type: Sequelize.DATE, allowNull: true },
    });

    await queryInterface.addConstraint("staff_services", {
      fields: ["service_id", "staff_id"],
      type: "unique",
      name: "unique_staff_service_pair",
    });

    await queryInterface.sequelize.query(`
      ALTER TABLE "staff_services"
        ADD CONSTRAINT "chk_staff_services_price_type" CHECK (price_type IN ('from', 'fixed', 'free'));
    `);
  },

  async down(queryInterface) {
    await queryInterface.dropTable("staff_services");
  },
};

