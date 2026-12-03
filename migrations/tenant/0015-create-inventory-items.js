"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("inventory_items", {
      id: { type: Sequelize.INTEGER, allowNull: false, autoIncrement: true, primaryKey: true },
      uuid: { type: Sequelize.UUID, defaultValue: Sequelize.UUIDV4, unique: true, allowNull: false },
      category_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: "items_category", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      item_type: { type: Sequelize.STRING(20), allowNull: false, defaultValue: "product" },
      name: { type: Sequelize.STRING, allowNull: false },
      brand: { type: Sequelize.STRING, allowNull: true },
      logo: { type: Sequelize.STRING, allowNull: true },
      variant_name: { type: Sequelize.STRING, allowNull: true },
      unit: { type: Sequelize.STRING, allowNull: true },
      unit_price: { type: Sequelize.DECIMAL(10, 2), allowNull: true },
      current_stock: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
      min_stock_level: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
      created_at: { type: Sequelize.DATE, allowNull: false },
      updated_at: { type: Sequelize.DATE, allowNull: false },
      deleted_at: { type: Sequelize.DATE, allowNull: true },
    });

    await queryInterface.addIndex("inventory_items", ["name", "brand", "variant_name"], {
      unique: true,
      name: "inventory_items_unique_constraint",
    });
    await queryInterface.sequelize.query(`
      ALTER TABLE "inventory_items"
        ADD CONSTRAINT "chk_inventory_items_type" CHECK (item_type IN ('product', 'equipment'));
    `);
  },

  async down(queryInterface) {
    await queryInterface.dropTable("inventory_items");
  },
};

