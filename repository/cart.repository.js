const { Cart, Salon } = require("../models");
const BaseRepository = require("./base.repository");
const tenantContext = require("../libs/tenant-context");

class CartRepository extends BaseRepository {
  constructor(payload) {
    super(payload);
  }

  cartIncludes() {
    return [
      {
        association: "cart_items",
        where: { deleted_at: null },
        required: false,
        include: [
          {
            association: "service",
            attributes: ["id", "uuid", "name", "logo", "gender", "duration", "price", "parent_id", "discount", "discount_type"],
          },
          {
            association: "staff",
            attributes: ["id", "uuid", "first_name", "last_name", "photos"],
            required: false,
          },
        ],
        order: [["id", "ASC"]],
      },
    ];
  }

  async _attachSalon(cartInstance) {
    if (!cartInstance) return null;
    const cartJson = cartInstance.toJSON ? cartInstance.toJSON() : { ...cartInstance };
    const schema = tenantContext.getSchema();
    if (schema) {
      const salon = await Salon.findOne({
        where: { schema_name: schema },
        attributes: [
          "id",
          "uuid",
          "name",
          "logo",
          "address",
          "type",
          "business_hours",
          "allowed_payment_policies",
          "deposit_percentage",
          "stripe_account_id",
        ],
      });
      cartJson.salon = salon ? salon.toJSON() : null;
    }
    return cartJson;
  }

  async getCartById(id) {
    const cart = await this.findOne({ id, deleted_at: null }, this.cartIncludes());
    return await this._attachSalon(cart);
  }

  async getCartByUuid(uuid) {
    const cart = await this.findOne({ uuid, deleted_at: null }, this.cartIncludes());
    return await this._attachSalon(cart);
  }

  async getActiveCartByCustomerId(customerId) {
    const cart = await this.findOne({ customer_id: customerId, deleted_at: null }, this.cartIncludes());
    return await this._attachSalon(cart);
  }
}

module.exports = new CartRepository({ model: Cart });
