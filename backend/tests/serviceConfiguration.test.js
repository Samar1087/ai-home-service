import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateServicePrice,
  getDefaultServiceConfiguration,
  validateServiceConfiguration,
} from '../src/utils/serviceConfiguration.js';

test('default configurations are available for the requested service categories', () => {
  for (const category of [
    'cleaner',
    'plumber',
    'electrician',
    'ac_technician',
    'painter',
    'carpenter',
    'appliance_repair',
    'pest_control',
    'gardener',
    'moving',
  ]) {
    const config = getDefaultServiceConfiguration(category, 1000);
    assert.ok(config.options.length > 0, `${category} should have booking options`);
    assert.deepEqual(validateServiceConfiguration(config), config);
  }
});

test('size, per-unit, materials, and add-ons produce a server price breakdown', () => {
  const service = {
    basePrice: 1000,
    ...getDefaultServiceConfiguration('cleaner', 1000),
  };
  const price = calculateServicePrice(service, {
    house_size: 'medium',
    property_type: 'portion',
    bedrooms: 2,
    bathrooms: 1,
    cleaning_type: 'regular',
    frequency: 'one_time',
  }, ['kitchen']);

  assert.equal(price.priceBreakdown.labor, 1550);
  assert.equal(price.priceBreakdown.materials, 0);
  assert.equal(price.priceBreakdown.total, 2050);
  assert.equal(price.priceBreakdown.addOns[0].amount, 500);
  assert.equal(price.selectedAddOns[0].label, 'Kitchen cleaning');
});

test('area-based pricing and materials are included in the estimate', () => {
  const service = {
    basePrice: 500,
    ...getDefaultServiceConfiguration('pest_control', 500),
  };
  const price = calculateServicePrice(service, {
    pest_type: 'insects',
    area: 500,
    infestation: 'low',
    property_access: 'standard',
  }, ['prevention']);

  assert.equal(price.priceBreakdown.labor, 1500);
  assert.equal(price.priceBreakdown.materials, 0);
  assert.equal(price.priceBreakdown.addOns[0].chargeType, 'material');
  assert.equal(price.priceBreakdown.total, 2100);
});

test('conditional required fields and unavailable add-ons are rejected', () => {
  const service = {
    basePrice: 2500,
    ...getDefaultServiceConfiguration('painter', 2500),
  };

  assert.throws(() => calculateServicePrice(service, { work_scope: 'individual' }, []), /Number of rooms/);
});

test('invalid optional dates return a validation error instead of crashing price calculation', () => {
  const service = {
    basePrice: 500,
    options: [
      { key: 'service_date', label: 'Service date', type: 'date', enabled: true, required: false },
    ],
    addOns: [],
    pricingRules: { model: 'fixed', baseLabor: 500 },
  };

  assert.throws(
    () => calculateServicePrice(service, { service_date: '9999-99-99' }, []),
    /valid date/,
  );
  assert.throws(() => calculateServicePrice(service, {
    work_scope: 'whole_house',
    added_rooms: 0,
    individual_rooms: 2,
  }, []), /unavailable/);
  assert.throws(() => calculateServicePrice(service, {
    work_scope: 'whole_house',
    added_rooms: 0,
  }, ['not_a_real_addon']), /unavailable/);
});

test('painting supports whole-house base fees and per-room individual jobs', () => {
  const service = {
    basePrice: 2500,
    ...getDefaultServiceConfiguration('painter', 2500),
  };
  const wholeHouse = calculateServicePrice(service, { work_scope: 'whole_house', added_rooms: 2 }, []);
  const individual = calculateServicePrice(service, { work_scope: 'individual', individual_rooms: 2 }, []);

  assert.equal(wholeHouse.estimatedAmount, 7500);
  assert.equal(individual.estimatedAmount, 5000);
});

test('custom quote configurations are marked for provider quotation', () => {
  const service = {
    basePrice: 900,
    options: [],
    addOns: [],
    pricingRules: { model: 'custom_quote', baseLabor: 900, baseMaterials: 0 },
  };
  const quote = calculateServicePrice(service);
  assert.equal(quote.quoteRequired, true);
  assert.equal(quote.priceBreakdown.quoteRequired, true);
});
