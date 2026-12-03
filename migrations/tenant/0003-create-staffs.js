"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("staffs", {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
      uuid: { type: Sequelize.UUID, defaultValue: Sequelize.UUIDV4, allowNull: false, unique: true },
      first_name: { type: Sequelize.STRING, allowNull: false },
      last_name: { type: Sequelize.STRING, allowNull: true },
      email: { type: Sequelize.STRING, allowNull: false },
      phone_number: { type: Sequelize.STRING, allowNull: false },
      additional_phone_number: { type: Sequelize.STRING, allowNull: true },
      dob: { type: Sequelize.STRING, allowNull: false },
      title: { type: Sequelize.STRING, allowNull: false },
      joining_date: { type: Sequelize.STRING, allowNull: false },
      end_date: { type: Sequelize.STRING, allowNull: true },
      address: { type: Sequelize.STRING, allowNull: false },
      emergency_contact: { type: Sequelize.JSON, allowNull: false },
      gender: { type: Sequelize.STRING(20), allowNull: false },
      active_hours: { type: Sequelize.JSON, allowNull: true },
      photos: { type: Sequelize.JSON, allowNull: true },
      staff_docs: { type: Sequelize.JSON, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false },
      updated_at: { type: Sequelize.DATE, allowNull: false },
      deleted_at: { type: Sequelize.DATE, allowNull: true },
    });

    await queryInterface.sequelize.query(`
      ALTER TABLE "staffs"
        ADD CONSTRAINT "chk_staffs_gender" CHECK (gender IN ('male', 'female', 'unisex'));
    `);
  },

  async down(queryInterface) {
    await queryInterface.dropTable("staffs");
  },
};

