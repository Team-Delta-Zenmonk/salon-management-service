const BaseRepository = require("./base.repository");
const { SalonTheme } = require("../models");

class SalonThemeRepository extends BaseRepository {
  constructor() {
    super({ model: SalonTheme });
  }
}

module.exports = new SalonThemeRepository();

