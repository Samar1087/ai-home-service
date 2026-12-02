import mongoose, { addMongoCompatibility, createMongoSchema } from './mongoModel.js';

const choiceSchema = new mongoose.Schema({
  value: { type: String, required: true },
  label: { type: String, required: true },
  priceAdjustment: { type: Number, default: 0 },
  chargeType: { type: String, enum: ['labor', 'material'], default: 'labor' },
  multiplier: { type: Number, default: 1, min: 0 },
  complexity: { type: Number, default: 0, min: 0 },
  requiredSkills: { type: [String], default: [] },
  requiredEquipment: { type: [String], default: [] },
  manpower: { type: Number, min: 1, default: 1 },
}, { _id: false });

const serviceOptionSchema = new mongoose.Schema({
  key: { type: String, required: true },
  label: { type: String, required: true },
  type: { type: String, enum: ['select', 'radio', 'checkbox', 'number', 'area', 'text', 'textarea', 'date', 'time'], required: true },
  enabled: { type: Boolean, default: true },
  required: { type: Boolean, default: false },
  placeholder: { type: String, default: '' },
  unit: { type: String, default: '' },
  min: { type: Number, default: null },
  max: { type: Number, default: null },
  step: { type: Number, default: 1 },
  choices: { type: [choiceSchema], default: [] },
  pricing: {
    mode: { type: String, enum: ['none', 'per_unit', 'multiplier'], default: 'none' },
    unitPrice: { type: Number, default: 0, min: 0 },
    chargeType: { type: String, enum: ['labor', 'material'], default: 'labor' },
  },
  visibleWhen: {
    optionKey: { type: String, default: null },
    value: { type: String, default: null },
  },
  requiredWhen: {
    optionKey: { type: String, default: null },
    value: { type: String, default: null },
  },
  jobSize: { type: Boolean, default: false },
}, { _id: false });

const addOnSchema = new mongoose.Schema({
  key: { type: String, required: true },
  label: { type: String, required: true },
  price: { type: Number, required: true, min: 0 },
  chargeType: { type: String, enum: ['labor', 'material'], default: 'labor' },
  enabled: { type: Boolean, default: true },
  description: { type: String, default: '' },
}, { _id: false });

const serviceSchema = createMongoSchema({
  name: { type: String, required: true },
  description: { type: String, default: null },
  basePrice: { type: Number, required: true, min: 0 },
  billingPeriod: { type: String, enum: ['per_job', 'monthly'], default: 'per_job', required: true },
  category: { type: String, required: true },
  icon: { type: String, default: null },
  options: { type: [serviceOptionSchema], default: [] },
  addOns: { type: [addOnSchema], default: [] },
  pricingRules: {
    model: { type: String, enum: ['fixed', 'size_based', 'quantity_based', 'area_based', 'complexity_based', 'custom_quote'], default: 'fixed' },
    baseLabor: { type: Number, min: 0, default: 0 },
    baseMaterials: { type: Number, min: 0, default: 0 },
    unitPrice: { type: Number, min: 0, default: 0 },
    sizeOptionKey: { type: String, default: null },
    quantityOptionKey: { type: String, default: null },
    areaOptionKey: { type: String, default: null },
    complexityOptionKey: { type: String, default: null },
    baseIncludedWhen: {
      optionKey: { type: String, default: null },
      value: { type: String, default: null },
    },
  },
  requiredSkills: { type: [String], default: [] },
  requiredEquipment: { type: [String], default: [] },
  manpowerRequired: { type: Number, min: 1, default: 1 },
  maxDistanceKm: { type: Number, min: 1, max: 100, default: 20 },
  configurationVersion: { type: Number, default: 0 },
});

export default addMongoCompatibility(mongoose.model('Service', serviceSchema));
