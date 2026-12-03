const { sequelize } = require("../config/db/db-connection");
const { badRequest } = require("../libs/error");
const tenantContext = require("../libs/tenant-context");

class BaseRepository {
  constructor({ model }) {
    this.model = model;
  }

  getActiveSchema() {
    if (this.model.isTenantModel === false) {
      return "public";
    }
    if (this.model.isTenantModel === true) {
      const schema = tenantContext.getSchema();
      if (!schema) {
        throw new Error(`Missing tenant context for tenant-scoped model: ${this.model.name}`);
      }
      return schema;
    }
    return tenantContext.getSchema();
  }

  getModel() {
    if (this.model.isTenantModel === false) {
      return this.model.schema("public");
    }
    if (this.model.isTenantModel === true) {
      const schema = tenantContext.getSchema();
      if (!schema) {
        throw new Error(`Missing tenant context for tenant-scoped model: ${this.model.name}`);
      }
      return this.model.schema(schema);
    }
    const schema = tenantContext.getSchema();
    return schema ? this.model.schema(schema) : this.model;
  }

  scopeIncludes(include, schema = this.getActiveSchema(), parentModel = this.model) {
    if (!include) return include;

    if (Array.isArray(include)) {
      return include.map((item) => this.scopeIncludes(item, schema, parentModel));
    }

    if (typeof include === "string") {
      const assoc = parentModel?.associations?.[include];
      if (assoc?.target && typeof assoc.target.schema === "function") {
        const model =
          assoc.target.isTenantModel === false
            ? assoc.target.schema("public")
            : schema
              ? assoc.target.schema(schema)
              : assoc.target;
        return { model, as: assoc.as };
      }
      return include;
    }

    if (typeof include === "function" && typeof include.schema === "function") {
      if (include.isTenantModel === false) return include.schema("public");
      return schema ? include.schema(schema) : include;
    }

    if (typeof include === "object") {
      const scoped = { ...include };
      let targetModel = scoped.model;

      if (!targetModel && scoped.association && parentModel?.associations?.[scoped.association]) {
        targetModel = parentModel.associations[scoped.association].target;
      }

      if (targetModel && typeof targetModel.schema === "function") {
        if (targetModel.isTenantModel === false) {
          scoped.model = targetModel.schema("public");
        } else if (schema) {
          scoped.model = targetModel.schema(schema);
        }
      }

      if (scoped.include) {
        scoped.include = this.scopeIncludes(scoped.include, schema, targetModel || parentModel);
      }
      return scoped;
    }

    return include;
  }

  async create(payload, options = {}) {
    const instance = await this.getModel().create(payload, options);
    return instance && instance.toJSON();
  }

  async count(payload) {
    const query = payload ? { ...payload } : {};
    if (query.include) {
      query.include = this.scopeIncludes(query.include);
    }
    return await this.getModel().count(query);
  }

  async getAll(options = {}) {
    const query = { ...options };
    if (query.include) {
      query.include = this.scopeIncludes(query.include);
    }
    return await this.getModel().findAll(query);
  }

  async update({ payload, criteria, options }) {
    return await this.getModel().update(payload, { where: criteria, ...options });
  }

  findById(id) {
    return this.items.find((item) => item.id === id);
  }

  async findOne(criteria, include = [], attributes = {}, options = {}) {
    const query = { where: criteria, include: this.scopeIncludes(include), attributes };
    if (options) Object.assign(query, options);

    return await this.getModel().findOne(query);
  }

  async findAll({
    criteria = {},
    include = [],
    order,
    attributes = {},
    offset = 0,
    paranoid = true,
    limit = null,
    transaction = null,
    lock = null,
  }) {
    let findQuery = {
      where: criteria,
      include: this.scopeIncludes(include),
      attributes,
      offset,
      order,
      paranoid,
      subQuery: false,
    };
    if (transaction) findQuery.transaction = transaction;
    if (limit) findQuery.limit = limit;
    if (lock) findQuery.lock = lock;

    return await this.getModel().findAll(findQuery);
  }

  async findAndCountAll({ criteria, include = [], order, attributes = {}, offset = 0, limit = 10 }) {
    return await this.getModel().findAndCountAll({
      where: criteria,
      include: this.scopeIncludes(include),
      attributes,
      offset,
      order,
      limit,
      distinct: true,
    });
  }

  async createBulk(payload, options) {
    return await this.getModel().bulkCreate(payload, options);
  }

  async destroy({ criteria, options = {} }) {
    return await this.getModel().destroy({ where: criteria, ...options });
  }

  async softDelete(criteria, options = null) {
    const response = await this.getModel().destroy({ where: criteria }, options);
    return response;
  }

  async startTransaction() {
    return sequelize.transaction();
  }

  async commitTransaction(transaction) {
    return transaction.commit();
  }

  async rollbackTransaction(transaction) {
    return transaction.rollback();
  }

  async handleManagedTransaction(callback) {
    return await sequelize.transaction(callback);
  }

  async getId(uuid) {
    const resp = await this.getModel().findOne({ where: { uuid } });
    if (resp === null) throw new badRequest("Invalid Id");
    return resp.toJSON().id;
  }
}

module.exports = BaseRepository;
