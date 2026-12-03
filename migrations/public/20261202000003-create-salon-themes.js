"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("salon_themes", {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
      uuid: { type: Sequelize.UUID, defaultValue: Sequelize.UUIDV4, allowNull: false, unique: true },
      salon_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: "salons", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      theme_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: "storefront_themes", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      amount: { type: Sequelize.DECIMAL(10, 2), allowNull: false, defaultValue: 0 },
      currency: { type: Sequelize.STRING(3), allowNull: false, defaultValue: "INR" },
      purchased_at: { type: Sequelize.DATE, allowNull: true },
      is_active: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal("CURRENT_TIMESTAMP") },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal("CURRENT_TIMESTAMP") },
      deleted_at: { type: Sequelize.DATE, allowNull: true },
    });

    await queryInterface.addConstraint("salon_themes", {
      fields: ["salon_id", "theme_id"],
      type: "unique",
      name: "salon_themes_salon_id_theme_id_unique",
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable("salon_themes");
  },
};

