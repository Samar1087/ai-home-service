const optionTypes = ['select', 'radio', 'checkbox', 'number', 'area', 'text', 'textarea', 'date', 'time'];
const pricingModels = ['fixed', 'size_based', 'quantity_based', 'area_based', 'complexity_based', 'custom_quote'];
const optionKeyPattern = /^[a-z][a-z0-9_]{0,49}$/;

const choice = (value, label, settings = {}) => ({ value, label, ...settings });
const option = (key, label, type, settings = {}) => ({
  key,
  label,
  type,
  step: type === 'area' ? 0.1 : 1,
  enabled: true,
  required: false,
  ...settings,
});
const addon = (key, label, price, settings = {}) => ({
  key,
  label,
  price,
  chargeType: 'labor',
  enabled: true,
  ...settings,
});

const configurations = {
  cleaner: {
    options: [
      option('house_size', 'House size', 'radio', {
        required: true,
        pricing: { mode: 'multiplier' },
        choices: [
          choice('small', 'Small', { multiplier: 0.8 }),
          choice('medium', 'Medium', { multiplier: 1 }),
          choice('large', 'Large', { multiplier: 1.5 }),
        ],
      }),
      option('property_type', 'Property type', 'select', {
        required: true,
        pricing: { mode: 'multiplier' },
        choices: [
          choice('apartment', 'Apartment', { multiplier: 0.9 }),
          choice('portion', 'Portion', { multiplier: 1 }),
          choice('full_house', 'Full house', { multiplier: 1.25 }),
        ],
      }),
      option('bedrooms', 'Bedrooms', 'number', { min: 0, max: 30, pricing: { mode: 'per_unit', unitPrice: 200 } }),
      option('bathrooms', 'Bathrooms', 'number', { min: 0, max: 30, pricing: { mode: 'per_unit', unitPrice: 150 } }),
      option('cleaning_type', 'Cleaning type', 'radio', {
        required: true,
        pricing: { mode: 'multiplier' },
        choices: [
          choice('regular', 'Regular', { multiplier: 1 }),
          choice('deep', 'Deep cleaning', { multiplier: 1.5 }),
        ],
      }),
      option('frequency', 'Frequency', 'select', {
        required: true,
        choices: [
          choice('one_time', 'One-time'),
          choice('weekly', 'Weekly', { multiplier: 0.9 }),
          choice('monthly', 'Monthly', { multiplier: 0.95 }),
        ],
        pricing: { mode: 'multiplier' },
      }),
    ],
    addOns: [
      addon('kitchen', 'Kitchen cleaning', 500),
      addon('windows', 'Window cleaning', 400),
      addon('balcony', 'Balcony cleaning', 300),
      addon('fridge', 'Fridge cleaning', 400),
    ],
    pricingRules: { model: 'size_based', baseMaterials: 0, sizeOptionKey: 'house_size' },
  },
  plumber: {
    options: [
      option('job_type', 'Plumbing work', 'select', {
        required: true,
        choices: [choice('leak', 'Leak repair'), choice('drain', 'Drain clearing'), choice('fixture', 'Fixture installation'), choice('pipe', 'Pipe repair')],
      }),
      option('severity', 'Issue severity', 'radio', {
        required: true,
        pricing: { mode: 'multiplier' },
        choices: [
          choice('minor', 'Minor', { multiplier: 1, complexity: 1 }),
          choice('moderate', 'Moderate', { multiplier: 1.35, complexity: 3 }),
          choice('major', 'Major', { multiplier: 1.8, complexity: 5, requiredSkills: ['pipe_repair'] }),
        ],
      }),
      option('fixtures', 'Number of fixtures', 'number', { min: 1, max: 50, required: true, pricing: { mode: 'per_unit', unitPrice: 350 }, jobSize: true }),
      option('access', 'Access difficulty', 'select', {
        choices: [choice('standard', 'Standard access'), choice('restricted', 'Restricted access', { multiplier: 1.25, complexity: 4 })],
        pricing: { mode: 'multiplier' },
      }),
    ],
    addOns: [addon('inspection', 'Additional inspection', 400), addon('materials', 'Basic replacement materials', 800, { chargeType: 'material' })],
    pricingRules: { model: 'complexity_based', baseMaterials: 0, complexityOptionKey: 'severity' },
  },
  electrician: {
    options: [
      option('job_type', 'Electrical work', 'select', {
        required: true,
        choices: [choice('repair', 'Repair'), choice('installation', 'Installation'), choice('wiring', 'Wiring'), choice('inspection', 'Safety inspection')],
      }),
      option('points', 'Number of switches, lights, or outlets', 'number', { min: 1, max: 100, required: true, pricing: { mode: 'per_unit', unitPrice: 300 }, jobSize: true }),
      option('wiring_length', 'New wiring length', 'area', { unit: 'meters', min: 0, pricing: { mode: 'per_unit', unitPrice: 100 } }),
      option('complexity', 'Job complexity', 'radio', {
        pricing: { mode: 'multiplier' },
        choices: [choice('standard', 'Standard', { multiplier: 1, complexity: 1 }), choice('complex', 'Complex', { multiplier: 1.6, complexity: 5, requiredSkills: ['electrical_wiring'] })],
      }),
    ],
    addOns: [addon('emergency', 'Urgent / after-hours visit', 700), addon('parts', 'Basic electrical materials', 500, { chargeType: 'material' })],
    pricingRules: { model: 'quantity_based', baseMaterials: 0, quantityOptionKey: 'points', unitPrice: 300 },
  },
  ac_technician: {
    options: [
      option('unit_type', 'AC type', 'select', {
        required: true,
        choices: [choice('split', 'Split AC'), choice('window', 'Window AC'), choice('central', 'Central AC', { multiplier: 1.8, complexity: 5 })],
      }),
      option('work_type', 'Required work', 'radio', {
        required: true,
        choices: [choice('maintenance', 'Maintenance'), choice('repair', 'Repair'), choice('installation', 'Installation')],
      }),
      option('units', 'Number of units', 'number', { min: 1, max: 30, required: true, pricing: { mode: 'per_unit', unitPrice: 900 }, jobSize: true }),
      option('issue_severity', 'Issue severity', 'select', {
        choices: [choice('minor', 'Minor', { multiplier: 1, complexity: 1 }), choice('moderate', 'Moderate', { multiplier: 1.3, complexity: 3 }), choice('major', 'Major', { multiplier: 1.7, complexity: 5 })],
        pricing: { mode: 'multiplier' },
      }),
    ],
    addOns: [addon('gas_refill', 'Refrigerant refill', 1800, { chargeType: 'material' }), addon('filter', 'Filter replacement', 600, { chargeType: 'material' })],
    pricingRules: { model: 'quantity_based', baseMaterials: 0, quantityOptionKey: 'units', unitPrice: 900 },
  },
  painter: {
    options: [
      option('work_scope', 'Painting scope', 'radio', {
        required: true,
        choices: [choice('whole_house', 'Whole house'), choice('individual', 'Individual rooms')],
      }),
      option('added_rooms', 'Additional rooms', 'number', {
        min: 0,
        max: 100,
        pricing: { mode: 'per_unit', unitPrice: 2500 },
        visibleWhen: { optionKey: 'work_scope', value: 'whole_house' },
        jobSize: true,
      }),
      option('individual_rooms', 'Number of rooms', 'number', {
        min: 1,
        max: 100,
        requiredWhen: { optionKey: 'work_scope', value: 'individual' },
        pricing: { mode: 'per_unit', unitPrice: 2500 },
        visibleWhen: { optionKey: 'work_scope', value: 'individual' },
        jobSize: true,
      }),
      option('paint_type', 'Paint type', 'select', {
        choices: [choice('standard', 'Standard paint'), choice('premium', 'Premium paint', { priceAdjustment: 1000 })],
      }),
      option('surface_condition', 'Surface condition', 'select', {
        choices: [choice('ready', 'Ready to paint', { complexity: 1 }), choice('repair', 'Needs surface repair', { priceAdjustment: 1200, complexity: 4, requiredSkills: ['surface_preparation'] })],
      }),
    ],
    addOns: [addon('ceilings', 'Paint ceilings', 700), addon('materials', 'Paint and supplies', 1500, { chargeType: 'material' })],
    pricingRules: {
      model: 'fixed',
      baseMaterials: 0,
      baseIncludedWhen: { optionKey: 'work_scope', value: 'whole_house' },
    },
  },
  carpenter: {
    options: [
      option('project_type', 'Carpentry work', 'select', {
        required: true,
        choices: [choice('repair', 'Furniture repair'), choice('cabinet', 'Cabinet work'), choice('door', 'Door or frame'), choice('custom', 'Custom furniture')],
      }),
      option('item_count', 'Number of items', 'number', { min: 1, max: 100, required: true, pricing: { mode: 'per_unit', unitPrice: 600 }, jobSize: true }),
      option('material', 'Material', 'radio', {
        choices: [choice('customer', 'Customer supplies material'), choice('wood', 'Standard wood', { priceAdjustment: 800, chargeType: 'material' }), choice('premium', 'Premium wood', { priceAdjustment: 1800, chargeType: 'material' })],
      }),
      option('complexity', 'Design complexity', 'select', {
        choices: [choice('simple', 'Simple', { multiplier: 1, complexity: 1 }), choice('detailed', 'Detailed', { multiplier: 1.5, complexity: 4 })],
        pricing: { mode: 'multiplier' },
      }),
    ],
    addOns: [addon('polishing', 'Polishing', 700), addon('pickup', 'Pickup and delivery', 500)],
    pricingRules: { model: 'quantity_based', baseMaterials: 0, quantityOptionKey: 'item_count', unitPrice: 600 },
  },
  appliance_repair: {
    options: [
      option('appliance_type', 'Appliance', 'select', {
        required: true,
        choices: [choice('refrigerator', 'Refrigerator'), choice('washing_machine', 'Washing machine'), choice('oven', 'Oven'), choice('other', 'Other appliance')],
      }),
      option('issue_type', 'Issue type', 'text', { required: true, placeholder: 'Describe the fault' }),
      option('unit_count', 'Number of appliances', 'number', { min: 1, max: 30, required: true, pricing: { mode: 'per_unit', unitPrice: 700 }, jobSize: true }),
      option('severity', 'Repair complexity', 'radio', {
        choices: [choice('basic', 'Basic', { multiplier: 1, complexity: 1 }), choice('advanced', 'Advanced', { multiplier: 1.6, complexity: 5, requiredSkills: ['appliance_diagnostics'] })],
        pricing: { mode: 'multiplier' },
      }),
    ],
    addOns: [addon('pickup', 'Pickup and return', 900), addon('parts', 'Common replacement parts', 1000, { chargeType: 'material' })],
    pricingRules: { model: 'quantity_based', baseMaterials: 0, quantityOptionKey: 'unit_count', unitPrice: 700 },
  },
  pest_control: {
    options: [
      option('pest_type', 'Pest type', 'select', {
        required: true,
        choices: [choice('insects', 'Insects'), choice('rodents', 'Rodents'), choice('termites', 'Termites', { multiplier: 1.6, complexity: 5 }), choice('other', 'Other')],
      }),
      option('area', 'Treatment area', 'area', { unit: 'square feet', min: 100, max: 100000, required: true, jobSize: true }),
      option('infestation', 'Infestation severity', 'radio', {
        pricing: { mode: 'multiplier' },
        choices: [choice('low', 'Low', { multiplier: 1, complexity: 1 }), choice('medium', 'Medium', { multiplier: 1.3, complexity: 3 }), choice('high', 'High', { multiplier: 1.7, complexity: 5 })],
      }),
      option('property_access', 'Property access', 'select', { choices: [choice('standard', 'Standard'), choice('difficult', 'Difficult', { priceAdjustment: 500 })] }),
    ],
    addOns: [addon('follow_up', 'Follow-up visit', 800), addon('prevention', 'Preventive treatment materials', 600, { chargeType: 'material' })],
    pricingRules: { model: 'area_based', baseMaterials: 0, areaOptionKey: 'area', unitPrice: 2 },
  },
  gardener: {
    options: [
      option('work_type', 'Garden work', 'checkbox', {
        required: true,
        choices: [choice('mowing', 'Mowing'), choice('pruning', 'Pruning'), choice('planting', 'Planting'), choice('cleanup', 'Garden cleanup')],
      }),
      option('garden_area', 'Garden area', 'area', { unit: 'square feet', min: 50, max: 100000, required: true, jobSize: true }),
      option('duration', 'Expected duration', 'number', { unit: 'hours', min: 1, max: 100, pricing: { mode: 'per_unit', unitPrice: 500 } }),
      option('difficulty', 'Terrain difficulty', 'radio', {
        pricing: { mode: 'multiplier' },
        choices: [choice('easy', 'Easy', { multiplier: 1, complexity: 1 }), choice('steep', 'Steep or difficult terrain', { multiplier: 1.4, complexity: 4 })],
      }),
    ],
    addOns: [addon('green_waste', 'Green waste removal', 700), addon('plants', 'Plants and soil', 1200, { chargeType: 'material' })],
    pricingRules: { model: 'area_based', baseMaterials: 0, areaOptionKey: 'garden_area', unitPrice: 1 },
  },
  moving: {
    options: [
      option('property_size', 'Property size', 'select', {
        required: true,
        pricing: { mode: 'multiplier' },
        choices: [choice('small', 'Small apartment', { multiplier: 0.8 }), choice('medium', 'Medium home', { multiplier: 1 }), choice('large', 'Large home', { multiplier: 1.6 })],
      }),
      option('rooms', 'Rooms to move', 'number', { min: 1, max: 100, required: true, pricing: { mode: 'per_unit', unitPrice: 500 }, jobSize: true }),
      option('distance', 'Moving distance', 'number', { unit: 'kilometers', min: 1, max: 1000, required: true, pricing: { mode: 'per_unit', unitPrice: 100 } }),
      option('stairs', 'Stair access', 'radio', {
        choices: [choice('lift', 'Elevator available'), choice('stairs', 'Stairs only', { priceAdjustment: 800, complexity: 3 })],
      }),
      option('packing', 'Packing required', 'radio', { choices: [choice('no', 'No'), choice('yes', 'Yes', { priceAdjustment: 1200 })] }),
    ],
    addOns: [addon('unpacking', 'Unpacking', 900), addon('fragile', 'Fragile-item handling', 700)],
    pricingRules: { model: 'quantity_based', baseMaterials: 0, quantityOptionKey: 'rooms', unitPrice: 500 },
  },
};

const genericConfiguration = {
  options: [
    option('work_type', 'Type of work', 'text', { required: true, placeholder: 'Describe the requested work' }),
    option('quantity', 'Quantity', 'number', { min: 1, max: 100, pricing: { mode: 'per_unit', unitPrice: 0 }, jobSize: true }),
    option('complexity', 'Job complexity', 'select', {
      choices: [choice('standard', 'Standard', { multiplier: 1, complexity: 1 }), choice('complex', 'Complex', { multiplier: 1.5, complexity: 4 })],
      pricing: { mode: 'multiplier' },
    }),
  ],
  addOns: [],
  pricingRules: { model: 'fixed', baseMaterials: 0 },
};

const fail = (message) => {
  const error = new Error(message);
  error.status = 400;
  throw error;
};

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isPresent = (value) => value !== undefined && value !== null && value !== '';
const conditionMatches = (condition, values) => !condition?.optionKey
  || values[condition.optionKey] === condition.value;

export const getDefaultServiceConfiguration = (category, basePrice) => {
  const template = configurations[String(category || '').toLowerCase()] || genericConfiguration;
  const config = JSON.parse(JSON.stringify(template));
  config.pricingRules.baseLabor = Number(basePrice) || 0;
  return config;
};

export const validateServiceConfiguration = (configuration) => {
  if (!isPlainObject(configuration)
    || !Array.isArray(configuration.options)
    || !Array.isArray(configuration.addOns)
    || !isPlainObject(configuration.pricingRules)) {
    fail('Options, add-ons, and pricing rules must be provided in a valid configuration.');
  }

  const optionKeys = new Set();
  for (const item of configuration.options) {
    if (!isPlainObject(item)
      || !optionKeyPattern.test(item.key || '')
      || typeof item.label !== 'string'
      || !item.label.trim()
      || !optionTypes.includes(item.type)
      || optionKeys.has(item.key)
      || typeof item.enabled !== 'boolean'
      || typeof item.required !== 'boolean') {
      fail('Each service option needs a unique key, label, valid input type, and enabled/required settings.');
    }
    optionKeys.add(item.key);
    if (item.choices !== undefined && (!Array.isArray(item.choices) || item.choices.some((itemChoice) => (
      !isPlainObject(itemChoice)
      || typeof itemChoice.value !== 'string'
      || typeof itemChoice.label !== 'string'
      || (itemChoice.multiplier !== undefined
        && (!Number.isFinite(Number(itemChoice.multiplier)) || Number(itemChoice.multiplier) <= 0))
      || (itemChoice.priceAdjustment !== undefined && !Number.isFinite(Number(itemChoice.priceAdjustment)))
    )))) {
      fail(`Choices for "${item.label}" must have string values and labels.`);
    }
    if (item.choices && new Set(item.choices.map((itemChoice) => itemChoice.value)).size !== item.choices.length) {
      fail(`Choices for "${item.label}" must have unique values.`);
    }
    if (['select', 'radio'].includes(item.type) && !item.choices?.length) {
      fail(`"${item.label}" needs at least one selectable value.`);
    }
    if ((item.min !== undefined && item.max !== undefined)
      && item.min !== null && item.max !== null && Number(item.min) > Number(item.max)) {
      fail(`Minimum value cannot exceed maximum for "${item.label}".`);
    }
    for (const condition of [item.visibleWhen, item.requiredWhen]) {
      if (condition?.optionKey && !optionKeyPattern.test(condition.optionKey)) {
        fail(`Conditions for "${item.label}" reference an invalid option key.`);
      }
    }
    if (item.pricing && (!isPlainObject(item.pricing)
      || !['none', 'per_unit', 'multiplier'].includes(item.pricing.mode)
      || (item.pricing.chargeType !== undefined && !['labor', 'material'].includes(item.pricing.chargeType))
      || (item.pricing.unitPrice !== undefined && (!Number.isFinite(Number(item.pricing.unitPrice)) || Number(item.pricing.unitPrice) < 0)))) {
      fail(`Pricing for "${item.label}" is invalid.`);
    }
  }

  const addonKeys = new Set();
  for (const item of configuration.addOns) {
    if (!isPlainObject(item)
      || !optionKeyPattern.test(item.key || '')
      || typeof item.label !== 'string'
      || !item.label.trim()
      || !Number.isFinite(Number(item.price))
      || Number(item.price) < 0
      || !['labor', 'material'].includes(item.chargeType)
      || typeof item.enabled !== 'boolean'
      || addonKeys.has(item.key)) {
      fail('Each add-on needs a unique key, label, non-negative price, charge type, and enabled setting.');
    }
    addonKeys.add(item.key);
  }

  const { pricingRules } = configuration;
  if (!pricingModels.includes(pricingRules.model)
    || !Number.isFinite(Number(pricingRules.baseLabor))
    || Number(pricingRules.baseLabor) < 0
    || !Number.isFinite(Number(pricingRules.baseMaterials || 0))
    || Number(pricingRules.baseMaterials || 0) < 0
    || !Number.isFinite(Number(pricingRules.unitPrice || 0))
    || Number(pricingRules.unitPrice || 0) < 0) {
    fail('Pricing model, labor charge, material charge, or unit price is invalid.');
  }

  for (const key of [
    pricingRules.sizeOptionKey,
    pricingRules.quantityOptionKey,
    pricingRules.areaOptionKey,
    pricingRules.complexityOptionKey,
    pricingRules.baseIncludedWhen?.optionKey,
  ].filter(Boolean)) {
    if (!optionKeys.has(key)) fail(`Pricing rule references unknown option "${key}".`);
  }
  for (const item of configuration.options) {
    for (const condition of [item.visibleWhen, item.requiredWhen]) {
      if (condition?.optionKey && !optionKeys.has(condition.optionKey)) {
        fail(`Condition for "${item.label}" references unknown option "${condition.optionKey}".`);
      }
    }
  }
  const requiredPricingOption = {
    size_based: pricingRules.sizeOptionKey,
    quantity_based: pricingRules.quantityOptionKey,
    area_based: pricingRules.areaOptionKey,
    complexity_based: pricingRules.complexityOptionKey,
  }[pricingRules.model];
  if (['size_based', 'quantity_based', 'area_based', 'complexity_based'].includes(pricingRules.model)
    && !requiredPricingOption) {
    fail(`Pricing model "${pricingRules.model}" needs a matching service option.`);
  }
  const keyedPricingOption = configuration.options.find((item) => item.key === requiredPricingOption);
  if ((pricingRules.model === 'quantity_based' && keyedPricingOption?.type !== 'number')
    || (pricingRules.model === 'area_based' && !['area', 'number'].includes(keyedPricingOption?.type))
    || (['size_based', 'complexity_based'].includes(pricingRules.model)
      && !['select', 'radio'].includes(keyedPricingOption?.type))) {
    fail(`Pricing model "${pricingRules.model}" uses an incompatible service option.`);
  }
  for (const condition of [pricingRules.baseIncludedWhen]) {
    if (condition?.optionKey && !optionKeys.has(condition.optionKey)) {
      fail(`Pricing condition references unknown option "${condition.optionKey}".`);
    }
  }

  return {
    options: configuration.options,
    addOns: configuration.addOns,
    pricingRules,
  };
};

export const calculateServicePrice = (service, selectedOptions = {}, selectedAddOns = []) => {
  if (!isPlainObject(selectedOptions) || !Array.isArray(selectedAddOns)) {
    fail('Service selections must include an options object and add-ons list.');
  }

  const options = Array.isArray(service.options) ? service.options : [];
  const activeOptions = options.filter((item) => item.enabled
    && conditionMatches(item.visibleWhen, selectedOptions));
  const activeKeys = new Set(activeOptions.map((item) => item.key));
  const selectedKeys = Object.keys(selectedOptions);
  if (selectedKeys.some((key) => !activeKeys.has(key))) {
    fail('One or more selected options are unavailable for this service.');
  }

  const optionMap = new Map(options.map((item) => [item.key, item]));
  for (const item of options) {
    if (!item.enabled || !conditionMatches(item.visibleWhen, selectedOptions)) continue;
    const value = selectedOptions[item.key];
    const required = item.required
      || (Boolean(item.requiredWhen?.optionKey) && conditionMatches(item.requiredWhen, selectedOptions));
    const hasRequiredValue = isPresent(value)
      && (!Array.isArray(value) || value.length > 0)
      && !(item.type === 'checkbox' && value === false);
    if (required && !hasRequiredValue && value !== 0) {
      fail(`"${item.label}" is required.`);
    }
    if (!isPresent(value)) continue;

    if (['select', 'radio'].includes(item.type)) {
      if (!Array.isArray(item.choices) || !item.choices.some((itemChoice) => itemChoice.value === value)) {
        fail(`Choose a valid value for "${item.label}".`);
      }
    } else if (item.type === 'checkbox' && Array.isArray(item.choices) && item.choices.length) {
      if (!Array.isArray(value)
        || new Set(value).size !== value.length
        || value.some((entry) => !item.choices.some((itemChoice) => itemChoice.value === entry))) {
        fail(`Choose valid values for "${item.label}".`);
      }
    } else if (item.type === 'number' || item.type === 'area') {
      const parsed = Number(value);
      if (!Number.isFinite(parsed)
        || (item.min !== undefined && item.min !== null && parsed < Number(item.min))
        || (item.max !== undefined && item.max !== null && parsed > Number(item.max))
        || (Number(item.step) > 0 && Math.abs((parsed - Number(item.min || 0)) / Number(item.step)
          - Math.round((parsed - Number(item.min || 0)) / Number(item.step))) > 0.000001)) {
        fail(`Enter a valid ${item.unit || 'number'} for "${item.label}".`);
      }
      selectedOptions[item.key] = parsed;
    } else if (item.type === 'checkbox' && typeof value !== 'boolean') {
      fail(`Choose a valid value for "${item.label}".`);
    } else if (item.type === 'date') {
      const date = /^\d{4}-\d{2}-\d{2}$/.test(String(value))
        ? new Date(`${value}T00:00:00.000Z`)
        : null;
      if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
        fail(`Enter a valid date for "${item.label}".`);
      }
    } else if (item.type === 'time'
      && (!/^\d{2}:\d{2}$/.test(String(value))
        || Number(String(value).slice(0, 2)) > 23
        || Number(String(value).slice(3, 5)) > 59)) {
      fail(`Enter a valid time for "${item.label}".`);
    } else if (['text', 'textarea'].includes(item.type)
      && (typeof value !== 'string' || value.length > 1000)) {
      fail(`Enter text of 1,000 characters or fewer for "${item.label}".`);
    }
  }

  const addons = Array.isArray(service.addOns) ? service.addOns : [];
  const addonMap = new Map(addons.filter((item) => item.enabled).map((item) => [item.key, item]));
  if (selectedAddOns.some((key) => typeof key !== 'string' || !addonMap.has(key))
    || new Set(selectedAddOns).size !== selectedAddOns.length) {
    fail('One or more selected add-ons are unavailable for this service.');
  }

  const rules = service.pricingRules || { model: 'fixed', baseLabor: service.basePrice, baseMaterials: 0 };
  const matchesBaseCondition = conditionMatches(rules.baseIncludedWhen, selectedOptions);
  let labor = matchesBaseCondition ? Number(rules.baseLabor ?? service.basePrice) : 0;
  let materials = Number(rules.baseMaterials || 0);
  let multiplier = 1;
  let quantityCharge = 0;
  let areaCharge = 0;
  let complexity = 0;
  let complexityCount = 0;
  let manpowerRequired = Number(service.manpowerRequired || 1);
  let laborAdjustments = 0;
  let materialAdjustments = 0;
  let jobSize = 0;
  const requiredSkills = new Set(Array.isArray(service.requiredSkills) ? service.requiredSkills : []);
  const requiredEquipment = new Set(Array.isArray(service.requiredEquipment) ? service.requiredEquipment : []);
  const optionCharges = [];

  for (const item of activeOptions) {
    const value = selectedOptions[item.key];
    if (!isPresent(value)) continue;
    if (item.jobSize && Number.isFinite(Number(value))) jobSize = Math.max(jobSize, Number(value));
    const chosenValues = Array.isArray(value) ? value : [value];
    for (const chosenValue of chosenValues) {
      const selectedChoice = item.choices?.find((itemChoice) => itemChoice.value === chosenValue);
      if (selectedChoice) {
        const isRuleMultiplier = (rules.model === 'size_based' && item.key === rules.sizeOptionKey)
          || (rules.model === 'complexity_based' && item.key === rules.complexityOptionKey);
        if (item.pricing?.mode === 'multiplier' && !isRuleMultiplier) multiplier *= Number(selectedChoice.multiplier || 1);
        if (Number.isFinite(Number(selectedChoice.complexity)) && Number(selectedChoice.complexity) > 0) {
          complexity += Number(selectedChoice.complexity);
          complexityCount += 1;
        }
        for (const skill of selectedChoice.requiredSkills || []) requiredSkills.add(skill);
        for (const equipment of selectedChoice.requiredEquipment || []) requiredEquipment.add(equipment);
        manpowerRequired = Math.max(manpowerRequired, Number(selectedChoice.manpower || 1));
        if (Number(selectedChoice.priceAdjustment || 0) !== 0) {
          const amount = Number(selectedChoice.priceAdjustment);
          if (selectedChoice.chargeType === 'material') materialAdjustments += amount;
          else laborAdjustments += amount;
          optionCharges.push({ label: `${item.label}: ${selectedChoice.label}`, amount, chargeType: selectedChoice.chargeType || 'labor' });
        }
      }
    }
  }

  if (rules.model === 'size_based') {
    const sizeOption = optionMap.get(rules.sizeOptionKey);
    const value = selectedOptions[rules.sizeOptionKey];
    const selectedChoice = sizeOption?.choices?.find((itemChoice) => itemChoice.value === value);
    multiplier *= Number(selectedChoice?.multiplier || 1);
  } else if (rules.model === 'complexity_based') {
    const complexityOption = optionMap.get(rules.complexityOptionKey);
    const value = selectedOptions[rules.complexityOptionKey];
    const selectedChoice = complexityOption?.choices?.find((itemChoice) => itemChoice.value === value);
    multiplier *= Number(selectedChoice?.multiplier || 1);
  } else if (rules.model === 'quantity_based') {
    quantityCharge = Number(selectedOptions[rules.quantityOptionKey] || 0) * Number(rules.unitPrice || 0);
  } else if (rules.model === 'area_based') {
    areaCharge = Number(selectedOptions[rules.areaOptionKey] || 0) * Number(rules.unitPrice || 0);
  }

  labor = (labor * multiplier) + quantityCharge + areaCharge + laborAdjustments;
  materials += materialAdjustments;

  for (const item of activeOptions) {
    const value = selectedOptions[item.key];
    if (!isPresent(value) || item.pricing?.mode !== 'per_unit') continue;
    if ((rules.model === 'quantity_based' && item.key === rules.quantityOptionKey)
      || (rules.model === 'area_based' && item.key === rules.areaOptionKey)) continue;
    const amount = Number(value) * Number(item.pricing.unitPrice || 0);
    if (item.pricing.chargeType === 'material') materials += amount;
    else labor += amount;
    if (amount) optionCharges.push({ label: item.label, amount, chargeType: 'labor' });
  }

  const selectedAddonSnapshots = selectedAddOns.map((key) => {
    const item = addonMap.get(key);
    const amount = Number(item.price);
    return { key: item.key, label: item.label, amount, chargeType: item.chargeType };
  });

  const addOnTotal = selectedAddonSnapshots.reduce((sum, item) => sum + item.amount, 0);
  const total = labor + materials + addOnTotal;
  if (!Number.isFinite(labor) || !Number.isFinite(materials) || labor < 0 || materials < 0
    || !Number.isSafeInteger(Math.round(total * 100))) {
    fail('The calculated service price is invalid.');
  }

  const selectedOptionSnapshots = activeOptions
    .filter((item) => isPresent(selectedOptions[item.key]))
    .map((item) => {
      const value = selectedOptions[item.key];
      const labels = Array.isArray(value)
        ? value.map((entry) => item.choices?.find((itemChoice) => itemChoice.value === entry)?.label || entry)
        : item.choices?.find((itemChoice) => itemChoice.value === value)?.label || value;
      return { key: item.key, label: item.label, value, displayValue: labels };
    });
  return {
    selectedOptions: Object.fromEntries(selectedOptionSnapshots.map(({ key, value }) => [key, value])),
    optionSnapshot: selectedOptionSnapshots,
    selectedAddOns: selectedAddonSnapshots,
    priceBreakdown: {
      model: rules.model,
      labor: Number(labor.toFixed(2)),
      materials: Number(materials.toFixed(2)),
      optionCharges,
      addOns: selectedAddonSnapshots,
      total: Number(total.toFixed(2)),
      estimated: true,
      quoteRequired: rules.model === 'custom_quote',
    },
    estimatedAmount: Number(total.toFixed(2)),
    quoteRequired: rules.model === 'custom_quote',
    jobComplexity: complexityCount ? complexity / complexityCount : 0,
    jobSize,
    requiredSkills: [...requiredSkills],
    requiredEquipment: [...requiredEquipment],
    manpowerRequired,
  };
};
