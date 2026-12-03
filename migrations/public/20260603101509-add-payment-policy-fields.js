"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    const salonDesc = await queryInterface.describeTable("salons");
    if (!salonDesc.allowed_payment_policies) {
      await queryInterface.addColumn("salons", "allowed_payment_policies", {
        type: Sequelize.JSON,
        allowNull: false,
        defaultValue: '["pay_at_venue"]',
      });
    }
    if (!salonDesc.deposit_percentage) {
      await queryInterface.addColumn("salons", "deposit_percentage", {
        type: Sequelize.INTEGER,
        allowNull: true,
      });
    }
  },

  async down(queryInterface) {
    const salonDesc = await queryInterface.describeTable("salons");
    if (salonDesc.deposit_percentage) {
      await queryInterface.removeColumn("salons", "deposit_percentage");
    }
    if (salonDesc.allowed_payment_policies) {
      await queryInterface.removeColumn("salons", "allowed_payment_policies");
    }
  },
};
