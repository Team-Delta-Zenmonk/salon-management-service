const { error } = require("../libs");
const { customerRepository, cartRepository } = require("../repository");
const cartService = require("./cart.service");
const uploadService = require("./upload.service");
const { normalizePhoneNumber } = require("../utils/phone.util");

exports.getCustomerCart = async ({ customerUuid, query = {} }) => {
  const customer = await customerRepository.findOne({ uuid: customerUuid });
  if (!customer) {
    throw new error.NotFound("Customer not found");
  }

  const cartCriteria = { customer_id: customer.id, deleted_at: null };

  const cart = await cartRepository.findOne(cartCriteria);
  if (!cart) return null;

  await cartService.syncCartState(cart);

  return await cartRepository.getCartById(cart.id);
};

exports.updateCustomerProfile = async ({ customer, body }) => {
  if (!customer) {
    throw new error.Unauthorized("Customer authentication required");
  }

  const existingCustomer = await customerRepository.findOne({ id: customer.id });
  if (!existingCustomer) {
    throw new error.NotFound("Customer not found");
  }

  const updatePayload = {};
  if (body.name !== undefined) {
    updatePayload.name = body.name;
  }
  if (body.phone_number !== undefined) {
    updatePayload.phone_number = body.phone_number;
  }
  if (body.gender !== undefined) {
    updatePayload.gender = body.gender;
  }
  if (body.profile_image !== undefined) {
    updatePayload.profile_image = body.profile_image;
  }

  await customerRepository.update({
    payload: updatePayload,
    criteria: { id: customer.id },
  });

  const updatedCustomer = await customerRepository.findOne({ id: customer.id });

  return {
    message: "Customer profile updated successfully",
    customer: updatedCustomer,
  };
};

exports.generateCustomerPresignedUrl = async ({ customer, files }) => {
  if (!customer) {
    throw new error.Unauthorized("Customer authentication required");
  }

  const preparedFiles = files.map((file) => ({
    ...file,
    folder: file.folder || "customer-profiles",
  }));

  return await uploadService.generatePresignedUrls({ files: preparedFiles });
};

exports.lookupCustomerByPhone = async ({ query }) => {
  const normalizedPhone = normalizePhoneNumber(query.phone);
  const customer = await customerRepository.findOne({ phone_number: normalizedPhone });

  if (!customer) {
    return {
      exists: false,
      customer: null,
    };
  }

  return {
    exists: true,
    customer: {
      id: customer.id,
      uuid: customer.uuid,
      name: customer.name,
      phone_number: customer.phone_number,
      email: customer.email || null,
      is_verified: Boolean(customer.is_verified),
    },
  };
};

exports.listSalonCustomers = async ({ query = {} }) => {
  return await customerRepository.findCustomersWithBookings({
    page: query.page,
    limit: query.limit,
    search: query.search,
    is_verified: query.is_verified,
    sort_by: query.sort_by,
  });
};
