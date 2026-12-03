"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("tenant_migrations", {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
      uuid: { type: Sequelize.UUID, defaultValue: Sequelize.UUIDV4, allowNull: false, unique: true },
      salon_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: "salons", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      schema_name: { type: Sequelize.STRING(64), allowNull: false },
      status: {
        type: Sequelize.ENUM("pending", "success", "failed"),
        allowNull: false,
        defaultValue: "pending",
      },
      error_message: { type: Sequelize.TEXT, allowNull: true },
      error_stack: { type: Sequelize.TEXT, allowNull: true },
      migrated_at: { type: Sequelize.DATE, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal("CURRENT_TIMESTAMP") },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal("CURRENT_TIMESTAMP") },
    });

    await queryInterface.addIndex("tenant_migrations", ["salon_id"], {
      name: "tenant_migrations_salon_id_idx",
    });
    await queryInterface.addIndex("tenant_migrations", ["schema_name"], {
      name: "tenant_migrations_schema_name_idx",
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable("tenant_migrations");
    await queryInterface.sequelize
      .query('DROP TYPE IF EXISTS "enum_tenant_migrations_status" CASCADE;')
      .catch(() => {});
  },
};

