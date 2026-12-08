"use strict";

module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(`
      ALTER TABLE customers
      ADD COLUMN IF NOT EXISTS is_verified BOOLEAN NOT NULL DEFAULT true,
      ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ NULL;
    `);
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query(`
      ALTER TABLE customers
      DROP COLUMN IF EXISTS verified_at,
      DROP COLUMN IF EXISTS is_verified;
    `);
  },
};
