"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("services", {
      id: { type: Sequelize.INTEGER, allowNull: false, autoIncrement: true, primaryKey: true },
      uuid: { type: Sequelize.UUID, defaultValue: Sequelize.UUIDV4, unique: true, allowNull: false },
      name: { type: Sequelize.STRING, allowNull: false },
      description: { type: Sequelize.TEXT, allowNull: true },
      logo: { type: Sequelize.STRING, allowNull: true },
      category_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: "categories", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      },
      parent_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: "services", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      is_active: { type: Sequelize.BOOLEAN, defaultValue: true },
      is_popular: { type: Sequelize.BOOLEAN, defaultValue: false },
      gender: { type: Sequelize.STRING(20), allowNull: false },
      price_type: { type: Sequelize.STRING(20), allowNull: false },
      price: { type: Sequelize.INTEGER, allowNull: false },
      discount: { type: Sequelize.INTEGER, allowNull: true },
      discount_type: { type: Sequelize.STRING(20), allowNull: true },
      duration: { type: Sequelize.INTEGER, allowNull: false },
      created_at: { type: Sequelize.DATE, allowNull: false },
      updated_at: { type: Sequelize.DATE, allowNull: false },
      deleted_at: { type: Sequelize.DATE, allowNull: true },
    });

    await queryInterface.sequelize.query(`
      ALTER TABLE "services"
        ADD CONSTRAINT "chk_services_gender" CHECK (gender IN ('male', 'female', 'unisex')),
        ADD CONSTRAINT "chk_services_price_type" CHECK (price_type IN ('from', 'fixed', 'free')),
        ADD CONSTRAINT "chk_services_discount_type" CHECK (discount_type IS NULL OR discount_type IN ('percentage', 'amount'));
    `);
  },

  async down(queryInterface) {
    await queryInterface.dropTable("services");
  },
};

