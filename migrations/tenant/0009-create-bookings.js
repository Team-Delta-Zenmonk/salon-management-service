"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("bookings", {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
      uuid: { type: Sequelize.UUID, defaultValue: Sequelize.UUIDV4, allowNull: false, unique: true },
      customer_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: "customers", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      total_price: { type: Sequelize.INTEGER, allowNull: false },
      total_duration: { type: Sequelize.INTEGER, allowNull: false },
      admin_booking: { type: Sequelize.JSONB, allowNull: true },
      created_by: { type: Sequelize.STRING(20), allowNull: false },
      cart_snapshot: { type: Sequelize.JSONB, allowNull: true },
      booking_type: { type: Sequelize.STRING(20), allowNull: false },
      booking_execution_mode: { type: Sequelize.STRING(20), allowNull: false },
      status: { type: Sequelize.STRING(20), allowNull: false },
      payment_policy: { type: Sequelize.STRING(30), allowNull: true },
      deposit_amount: { type: Sequelize.INTEGER, allowNull: true },
      amount_paid_online: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
      booking_start_time: { type: Sequelize.DATE, allowNull: false },
      booking_end_time: { type: Sequelize.DATE, allowNull: false },
      booking_date: { type: Sequelize.DATE, allowNull: false },
      expires_at: { type: Sequelize.DATE, allowNull: true },
      is_walk_in: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      reschedule_count: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
      max_reschedule_attempts: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 2 },
      rescheduled_at: { type: Sequelize.DATE, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false },
      updated_at: { type: Sequelize.DATE, allowNull: false },
      deleted_at: { type: Sequelize.DATE, allowNull: true },
    });

    await queryInterface.addIndex("bookings", ["customer_id"], { name: "idx_bookings_customer" });
    await queryInterface.sequelize.query(`
      ALTER TABLE "bookings"
        ADD CONSTRAINT "chk_bookings_created_by" CHECK (created_by IN ('CUSTOMER', 'ADMIN')),
        ADD CONSTRAINT "chk_bookings_type" CHECK (booking_type IN ('single', 'booking')),
        ADD CONSTRAINT "chk_bookings_execution_mode" CHECK (booking_execution_mode IN ('sequential', 'parallel')),
        ADD CONSTRAINT "chk_bookings_status" CHECK (status IN ('pending', 'confirmed', 'completed', 'cancelled', 'expired')),
        ADD CONSTRAINT "chk_bookings_payment_policy" CHECK (payment_policy IS NULL OR payment_policy IN ('pay_at_venue', 'partial_deposit', 'full_upfront'));
    `);
  },

  async down(queryInterface) {
    await queryInterface.dropTable("bookings");
  },
};

