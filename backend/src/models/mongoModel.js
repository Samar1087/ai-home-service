import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';

const operators = new Map([
  [Symbol.for('mongo.op.eq'), '$eq'],
  [Symbol.for('mongo.op.ne'), '$ne'],
  [Symbol.for('mongo.op.gt'), '$gt'],
  [Symbol.for('mongo.op.gte'), '$gte'],
  [Symbol.for('mongo.op.lt'), '$lt'],
  [Symbol.for('mongo.op.lte'), '$lte'],
  [Symbol.for('mongo.op.in'), '$in'],
  [Symbol.for('mongo.op.not'), '$not'],
  [Symbol.for('mongo.op.or'), '$or'],
  [Symbol.for('mongo.op.and'), '$and'],
]);

export const Op = Object.fromEntries(
  [...operators.keys()].map((symbol) => [symbol.description.split('.').at(-1), symbol]),
);

const normalizeWhere = (value) => {
  if (Array.isArray(value)) return value.map(normalizeWhere);
  if (!value || typeof value !== 'object' || value instanceof Date) return value;
  const result = {};
  for (const key of Reflect.ownKeys(value)) {
    const item = value[key];
    const normalized = normalizeWhere(item);
    const mongoKey = operators.get(key) || (key === 'id' ? '_id' : key);
    result[mongoKey] = Array.isArray(item) && !String(mongoKey).startsWith('$')
      ? { $in: normalized }
      : normalized;
  }
  return result;
};

const normalizeAttributes = (attributes) => {
  if (!Array.isArray(attributes)) return null;
  return attributes.map((attribute) => (attribute === 'id' ? '_id' : attribute)).join(' ');
};

const populateOptions = (includes = []) => includes.map((include) => ({
  path: include.as,
  ...(include.attributes ? { select: normalizeAttributes(include.attributes) } : {}),
  ...(include.include ? { populate: populateOptions(include.include) } : {}),
}));

const applyQueryOptions = (query, options = {}) => {
  const { where, attributes, order, limit, offset, include, transaction } = options;
  if (where) query.where(normalizeWhere(where));
  const selection = normalizeAttributes(attributes);
  if (selection) query.select(selection);
  if (order) {
    query.sort(Object.fromEntries(order.map(([field, direction]) => [field, direction.toLowerCase() === 'desc' ? -1 : 1])));
  }
  if (Number.isInteger(limit)) query.limit(limit);
  if (Number.isInteger(offset)) query.skip(offset);
  if (include?.length) query.populate(populateOptions(include));
  if (transaction) query.session(transaction);
  return query;
};

export const createMongoSchema = (fields, options = {}) => new mongoose.Schema({
  _id: { type: String, default: randomUUID },
  ...fields,
}, {
  timestamps: true,
  toJSON: {
    virtuals: true,
    transform(_document, result) {
      result.id = result._id;
      delete result._id;
      delete result.__v;
      if (options.hiddenFields) {
        for (const field of options.hiddenFields) delete result[field];
      }
      return result;
    },
  },
  toObject: { virtuals: true },
});

export const addMongoCompatibility = (model, { secretFields = [] } = {}) => {
  const nativeFind = model.find.bind(model);
  const nativeFindOne = model.findOne.bind(model);
  const nativeFindById = model.findById.bind(model);
  model.create = (documents, options = {}) => {
    const { transaction, ...rest } = options;
    if (Array.isArray(documents)) {
      return model.insertMany(documents, transaction ? { ...rest, session: transaction } : rest);
    }
    const document = new model(documents);
    return document.save(transaction ? { ...rest, transaction } : rest);
  };
  model.findByPk = (id, options = {}) => applyQueryOptions(nativeFindById(id), options);
  model.findAll = (options = {}) => applyQueryOptions(nativeFind(), options);
  model.findOne = (options = {}) => {
    const queryOptions = Object.prototype.hasOwnProperty.call(options, 'where')
      ? options
      : { where: options };
    return applyQueryOptions(nativeFindOne(), queryOptions);
  };
  model.count = (options = {}) => model.countDocuments(normalizeWhere(options.where || {}))
    .session(options.transaction || null);
  model.update = async (values, options = {}) => {
    const result = await model.updateMany(normalizeWhere(options.where || {}), values, {
      ...(options.transaction ? { session: options.transaction } : {}),
    });
    return [result.modifiedCount];
  };
  model.destroy = async (options = {}) => {
    const result = await model.deleteMany(normalizeWhere(options.where || {}), {
      ...(options.transaction ? { session: options.transaction } : {}),
    });
    return result.deletedCount;
  };
  model.bulkCreate = (documents, options = {}) => model.insertMany(documents, {
    ...(options.transaction ? { session: options.transaction } : {}),
  });
  model.findOrCreate = async ({ where, defaults = {} }) => {
    let document = await model.findOne(normalizeWhere(where));
    if (document) return [document, false];
    try {
      document = await model.create({ ...defaults, ...where });
      return [document, true];
    } catch (error) {
      if (error.code !== 11000) throw error;
      document = await model.findOne(normalizeWhere(where));
      if (!document) throw error;
      return [document, false];
    }
  };
  model.scope = (scopeName) => {
    if (scopeName !== 'withSecrets') return model;
    const withSecrets = (query) => secretFields.length
      ? query.select(secretFields.map((field) => `+${field}`).join(' '))
      : query;
    return {
      findOne(options = {}) {
        const queryOptions = Object.prototype.hasOwnProperty.call(options, 'where')
          ? options
          : { where: options };
        return withSecrets(applyQueryOptions(nativeFindOne(), queryOptions));
      },
      findByPk(id, options = {}) {
        return withSecrets(applyQueryOptions(nativeFindById(id), options));
      },
    };
  };
  model.unscoped = () => {
    if (!secretFields.length) return model;
    const includeSecrets = (query) => query.select(secretFields.map((field) => `+${field}`).join(' '));
    return {
      findOne(options = {}) {
        const queryOptions = Object.prototype.hasOwnProperty.call(options, 'where')
          ? options
          : { where: options };
        return includeSecrets(applyQueryOptions(nativeFindOne(), queryOptions));
      },
      findByPk(id, options = {}) {
        return includeSecrets(applyQueryOptions(nativeFindById(id), options));
      },
    };
  };

  const nativeSave = model.prototype.save;
  model.prototype.save = function save(options = {}) {
    const { transaction, ...rest } = options;
    return nativeSave.call(this, {
      ...rest,
      ...(transaction ? { session: transaction } : {}),
    });
  };
  model.prototype.update = async function update(values, options = {}) {
    this.set(values);
    await this.save(options);
    return this;
  };
  model.prototype.increment = async function increment(field, options = {}) {
    const { by = 1, transaction } = options;
    await this.constructor.updateOne(
      { _id: this._id },
      { $inc: { [field]: by } },
      transaction ? { session: transaction } : {},
    );
    this.set(field, (this.get(field) || 0) + by);
    return this;
  };
  model.prototype.destroy = function destroy(options = {}) {
    return this.deleteOne(options.transaction ? { session: options.transaction } : {});
  };

  return model;
};

export default mongoose;
