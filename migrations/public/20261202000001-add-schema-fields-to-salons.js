"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    const salonDesc = await queryInterface.describeTable("salons");

    if (!salonDesc.schema_name) {
      await queryInterface.addColumn("salons", "schema_name", {
        type: Sequelize.STRING(64),
        allowNull: true,
        unique: true,
      });
    }

    if (!salonDesc.schema_status) {
      await queryInterface.addColumn("salons", "schema_status", {
        type: Sequelize.ENUM("pending", "success", "failed"),
        allowNull: false,
        defaultValue: "pending",
      });
    }
  },

  async down(queryInterface) {
    const salonDesc = await queryInterface.describeTable("salons");
    if (salonDesc.schema_status) {
      await queryInterface.removeColumn("salons", "schema_status");
    }
    if (salonDesc.schema_name) {
      await queryInterface.removeColumn("salons", "schema_name");
    }
    await queryInterface.sequelize
      .query('DROP TYPE IF EXISTS "enum_salons_schema_status" CASCADE;')
      .catch(() => {});
  },
};

