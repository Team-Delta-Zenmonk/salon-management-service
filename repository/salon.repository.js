const { Salon, Staff, Category, Service, Holiday } = require("../models");
const BaseRepository = require("./base.repository");
const { getActiveStaffLiteral } = require("../utils/staff-status.util");
const { HolidayType } = require("../models/holiday/holiday-types");
const tenantContext = require("../libs/tenant-context");

class SalonRepository extends BaseRepository {
  constructor(payload) {
    super(payload);
  }

  async findByEmailReturnWithPassword(email) {
    return await this.getModel().scope("withPassword").findOne({ where: { email } });
  }

  async _attachTenantRelations(salonInstance, { limitStorefront = false } = {}) {
    if (!salonInstance) return null;
    const salonJson = salonInstance.toJSON ? salonInstance.toJSON() : { ...salonInstance };
    const schema = salonJson.schema_name || tenantContext.getSchema();

    if (!schema || salonJson.schema_status !== "success") {
      salonJson.staff = [];
      salonJson.categories = [];
      salonJson.services = [];
      salonJson.holidays = [];
      return salonJson;
    }

    const [staff, categories, services, holidays] = await Promise.all([
      Staff.schema(schema).findAll({
        where: getActiveStaffLiteral(),
        attributes: ["id", "uuid", "first_name", "last_name", "gender", "photos", "title", "active_hours"],
        ...(limitStorefront ? { limit: 10 } : {}),
      }),
      Category.schema(schema).findAll(),
      Service.schema(schema).findAll(
        limitStorefront
          ? {
              where: { parent_id: null },
              limit: 10,
              include: [
                {
                  model: Category.schema(schema),
                  as: "category",
                  attributes: ["id", "uuid", "name"],
                },
                {
                  model: Service.schema(schema),
                  as: "children",
                  required: false,
                },
              ],
            }
          : {},
      ),
      Holiday.schema(schema).findAll({
        where: { holiday_type: HolidayType.ENUM.SALON },
      }),
    ]);

    salonJson.staff = staff;
    salonJson.categories = categories;
    salonJson.services = services;
    salonJson.holidays = holidays;
    return salonJson;
  }

  async findByUuid(uuid) {
    const salon = await this.getModel().findOne({
      where: { uuid },
      attributes: {
        exclude: ["password", "reset_password_token", "reset_token_expiry", "deleted_at"],
      },
      include: [{ association: "storefrontTheme" }],
    });
    return this._attachTenantRelations(salon);
  }

  async findStorefrontProfileBySlug(slug) {
    const salon = await this.getModel().findOne({
      where: { slug, is_active: true },
      attributes: {
        exclude: ["password", "reset_password_token", "reset_token_expiry", "deleted_at"],
      },
      include: [{ association: "storefrontTheme" }],
    });
    return this._attachTenantRelations(salon, { limitStorefront: true });
  }

  async findBySlug(slug) {
    const salon = await this.getModel().findOne({
      where: { slug, is_active: true },
      attributes: {
        exclude: ["password", "reset_password_token", "reset_token_expiry", "deleted_at"],
      },
      include: [{ association: "storefrontTheme" }],
    });
    return this._attachTenantRelations(salon);
  }
}

module.exports = new SalonRepository({ model: Salon });
