const { Op } = require("sequelize");
const { sequelize } = require("../config/db/db-connection");
const { Customer } = require("../models");
const BaseRepository = require("./base.repository");

class CustomerRepository extends BaseRepository {
  constructor(payload) {
    super(payload);
  }

  async findCustomersWithBookings({ page = 1, limit = 10, search, is_verified, sort_by = "latest" } = {}) {
    const schema = this.getActiveSchema() || "public";
    const pageNum = Number(page) > 0 ? Number(page) : 1;
    const limitNum = Number(limit) > 0 ? Number(limit) : 10;
    const offset = (pageNum - 1) * limitNum;

    const where = {
      [Op.and]: [
        sequelize.literal(
          `EXISTS (SELECT 1 FROM "${schema}"."bookings" AS b WHERE b.customer_id = "Customer".id AND b.deleted_at IS NULL)`
        ),
      ],
    };

    if (is_verified === true || is_verified === "true") {
      where.is_verified = true;
    } else if (is_verified === false || is_verified === "false") {
      where.is_verified = false;
    }

    if (search && String(search).trim()) {
      const q = String(search).trim();
      where[Op.and].push({
        [Op.or]: [
          { name: { [Op.iLike]: `%${q}%` } },
          { phone_number: { [Op.iLike]: `%${q}%` } },
          { email: { [Op.iLike]: `%${q}%` } },
        ],
      });
    }

    const bookingsCountLiteral = sequelize.literal(
      `(SELECT COUNT(*)::int FROM "${schema}"."bookings" AS b WHERE b.customer_id = "Customer".id AND b.deleted_at IS NULL)`
    );
    const lastBookingLiteral = sequelize.literal(
      `(SELECT MAX(b.booking_date) FROM "${schema}"."bookings" AS b WHERE b.customer_id = "Customer".id AND b.deleted_at IS NULL)`
    );

    const order =
      sort_by === "most_bookings"
        ? [
            [bookingsCountLiteral, "DESC"],
            [lastBookingLiteral, "DESC"],
            ["created_at", "DESC"],
          ]
        : sort_by === "oldest"
          ? [
              [lastBookingLiteral, "ASC"],
              ["created_at", "ASC"],
            ]
          : [
              [lastBookingLiteral, "DESC"],
              ["created_at", "DESC"],
            ];

    const { count, rows } = await this.getModel().findAndCountAll({
      where,
      attributes: {
        include: [
          [bookingsCountLiteral, "bookings_count"],
          [lastBookingLiteral, "last_booking_date"],
        ],
      },
      order,
      limit: limitNum,
      offset,
    });

    return {
      total: count,
      page: pageNum,
      limit: limitNum,
      data: rows,
    };
  }
}

module.exports = new CustomerRepository({ model: Customer });
