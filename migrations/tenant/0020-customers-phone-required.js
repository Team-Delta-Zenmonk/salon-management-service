"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(`
      UPDATE customers
      SET phone_number = CONCAT('legacy_', id)
      WHERE phone_number IS NULL;
    `);

    await queryInterface.changeColumn("customers", "phone_number", {
      type: Sequelize.STRING(20),
      allowNull: false,
    });

    await queryInterface.sequelize.query(`
      DROP INDEX IF EXISTS customers_phone_number_unique_idx;
      CREATE UNIQUE INDEX IF NOT EXISTS customers_phone_number_unique_idx
      ON customers (phone_number)
      WHERE deleted_at IS NULL;
    `);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(`
      DROP INDEX IF EXISTS customers_phone_number_unique_idx;
      CREATE UNIQUE INDEX IF NOT EXISTS customers_phone_number_unique_idx
      ON customers (phone_number)
      WHERE phone_number IS NOT NULL AND deleted_at IS NULL;
    `);

    await queryInterface.changeColumn("customers", "phone_number", {
      type: Sequelize.STRING,
      allowNull: true,
    });
  },
};

