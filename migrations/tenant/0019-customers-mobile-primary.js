"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.changeColumn("customers", "email", {
      type: Sequelize.STRING,
      allowNull: true,
    });

    await queryInterface.sequelize.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS customers_phone_number_unique_idx
      ON customers (phone_number)
      WHERE phone_number IS NOT NULL AND deleted_at IS NULL;
    `);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(`
      DROP INDEX IF EXISTS customers_phone_number_unique_idx;
    `);

    await queryInterface.changeColumn("customers", "email", {
      type: Sequelize.STRING,
      allowNull: false,
    });
  },
};

