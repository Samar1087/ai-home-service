import { Service } from '../models/index.js';
import {
  calculateServicePrice,
  getDefaultServiceConfiguration,
  validateServiceConfiguration,
} from '../utils/serviceConfiguration.js';

export const getAllServices = async (req, res) => {
  try {
    const services = await Service.findAll();
    res.json(services);
  } catch (error) {
    console.error('Fetch services error:', error);
    res.status(500).json({ message: 'Failed to retrieve services' });
  }
};

export const createService = async (req, res) => {
  try {
    const { name, description, basePrice, category, icon } = req.body;
    const normalizedName = typeof name === 'string' ? name.trim() : '';
    const normalizedCategory = typeof category === 'string' ? category.trim() : '';
    const parsedPrice = Number(basePrice);
    const billingPeriod = req.body.billingPeriod === 'monthly' ? 'monthly' : 'per_job';

    if (!normalizedName || !normalizedCategory || !Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      return res.status(400).json({ message: 'A service name, category, and positive price are required.' });
    }
    const requiredSkills = req.body.requiredSkills ?? [];
    const requiredEquipment = req.body.requiredEquipment ?? [];
    const manpowerRequired = Number(req.body.manpowerRequired ?? 1);
    if (!Array.isArray(requiredSkills) || requiredSkills.some((item) => typeof item !== 'string' || !item.trim())
      || !Array.isArray(requiredEquipment) || requiredEquipment.some((item) => typeof item !== 'string' || !item.trim())
      || !Number.isInteger(manpowerRequired) || manpowerRequired < 1 || manpowerRequired > 50) {
      return res.status(400).json({ message: 'Provider skills, equipment, or manpower requirements are invalid.' });
    }

    const configProvided = ['options', 'addOns', 'pricingRules'].some((key) => req.body[key] !== undefined);
    const configuration = configProvided
      ? validateServiceConfiguration({
        options: req.body.options,
        addOns: req.body.addOns,
        pricingRules: req.body.pricingRules,
      })
      : getDefaultServiceConfiguration(normalizedCategory, parsedPrice);
    const service = await Service.create({
      name: normalizedName,
      description: typeof description === 'string' ? description.trim() : '',
      basePrice: parsedPrice,
      billingPeriod,
      category: normalizedCategory,
      icon: typeof icon === 'string' ? icon : normalizedCategory,
      ...configuration,
      requiredSkills: [...new Set(requiredSkills.map((item) => item.trim()))],
      requiredEquipment: [...new Set(requiredEquipment.map((item) => item.trim()))],
      manpowerRequired,
      configurationVersion: 1,
    });

    res.status(201).json({
      message: 'Service created successfully',
      service,
    });
  } catch (error) {
    if (error.status === 400) return res.status(400).json({ message: error.message });
    console.error('Create service error:', error);
    res.status(500).json({ message: 'Failed to create service', error: error.message });
  }
};

export const getServiceOptions = async (req, res) => {
  try {
    const service = await Service.findByPk(req.params.id);
    if (!service) return res.status(404).json({ message: 'Service not found.' });
    res.json({
      serviceId: service.id,
      options: service.options.filter((item) => item.enabled),
      addOns: service.addOns.filter((item) => item.enabled),
      pricingRules: service.pricingRules,
    });
  } catch (error) {
    console.error('Fetch service options error:', error);
    res.status(500).json({ message: 'Failed to retrieve service options.' });
  }
};

export const calculateServiceQuote = async (req, res) => {
  try {
    const service = await Service.findByPk(req.params.id);
    if (!service) return res.status(404).json({ message: 'Service not found.' });
    const pricing = calculateServicePrice(service, req.body.options || {}, req.body.addOns || []);
    res.json(pricing);
  } catch (error) {
    if (error.status === 400) return res.status(400).json({ message: error.message });
    console.error('Calculate service price error:', error);
    res.status(500).json({ message: 'Failed to calculate the service price.' });
  }
};

export const updateService = async (req, res) => {
  try {
    const service = await Service.findByPk(req.params.id);
    if (!service) return res.status(404).json({ message: 'Service not found.' });

    const {
      name, description, basePrice, category, icon, billingPeriod, requiredSkills,
      requiredEquipment, manpowerRequired,
    } = req.body;
    const originalBasePrice = service.basePrice;
    if (name !== undefined) {
      if (typeof name !== 'string' || !name.trim()) return res.status(400).json({ message: 'Service name is required.' });
      service.name = name.trim();
    }
    if (description !== undefined) {
      if (typeof description !== 'string') return res.status(400).json({ message: 'Service description must be text.' });
      service.description = description.trim();
    }
    if (basePrice !== undefined) {
      const parsedPrice = Number(basePrice);
      if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) return res.status(400).json({ message: 'Service price must be greater than zero.' });
      service.basePrice = parsedPrice;
    }
    if (category !== undefined) {
      if (typeof category !== 'string' || !category.trim()) return res.status(400).json({ message: 'Service category is required.' });
      service.category = category.trim();
    }
    if (icon !== undefined) service.icon = typeof icon === 'string' ? icon : service.category;
    if (billingPeriod !== undefined) {
      if (!['per_job', 'monthly'].includes(billingPeriod)) return res.status(400).json({ message: 'Service billing period is invalid.' });
      service.billingPeriod = billingPeriod;
    }
    if (requiredSkills !== undefined) {
      if (!Array.isArray(requiredSkills) || requiredSkills.some((skill) => typeof skill !== 'string' || !skill.trim())) {
        return res.status(400).json({ message: 'Required skills must be a list of non-empty strings.' });
      }
      service.requiredSkills = [...new Set(requiredSkills.map((skill) => skill.trim()))];
    }
    if (requiredEquipment !== undefined) {
      if (!Array.isArray(requiredEquipment) || requiredEquipment.some((item) => typeof item !== 'string' || !item.trim())) {
        return res.status(400).json({ message: 'Required equipment must be a list of non-empty strings.' });
      }
      service.requiredEquipment = [...new Set(requiredEquipment.map((item) => item.trim()))];
    }
    if (manpowerRequired !== undefined) {
      const parsedManpower = Number(manpowerRequired);
      if (!Number.isInteger(parsedManpower) || parsedManpower < 1 || parsedManpower > 50) {
        return res.status(400).json({ message: 'Required manpower must be a whole number between 1 and 50.' });
      }
      service.manpowerRequired = parsedManpower;
    }

    const hasConfiguration = ['options', 'addOns', 'pricingRules'].some((key) => req.body[key] !== undefined);
    if (hasConfiguration) {
      const configuration = validateServiceConfiguration({
        options: req.body.options ?? service.options,
        addOns: req.body.addOns ?? service.addOns,
        pricingRules: req.body.pricingRules ?? service.pricingRules,
      });
      service.options = configuration.options;
      service.addOns = configuration.addOns;
      service.pricingRules = configuration.pricingRules;
      if (basePrice !== undefined && Number(configuration.pricingRules.baseLabor) === Number(originalBasePrice)) {
        service.pricingRules.baseLabor = service.basePrice;
      }
    } else if (basePrice !== undefined) {
      service.pricingRules.baseLabor = service.basePrice;
    }

    service.configurationVersion = 1;
    await service.save();
    res.json({ message: 'Service updated successfully.', service });
  } catch (error) {
    if (error.status === 400) return res.status(400).json({ message: error.message });
    console.error('Update service error:', error);
    res.status(500).json({ message: 'Failed to update service.' });
  }
};

// Seed utility to initialize services if empty
export const seedDefaultServices = async () => {
  try {
    const count = await Service.count();
    if (count === 0) {
      console.log('Seeding default services...');
      await Service.bulkCreate([
        {
          name: 'Home Electrical Repair & Installation',
          description: 'Fixing short circuits, wiring, installing fans, lights, and appliances safely.',
          basePrice: 500.00,
          category: 'electrician',
          icon: 'electrician',
        },
        {
          name: 'Plumbing Service & Pipe Leak Fixes',
          description: 'Fixing water leaks, tap installs, clearing blocked pipes and drainage lines.',
          basePrice: 600.00,
          category: 'plumber',
          icon: 'plumber',
        },
        {
          name: 'Deep Home & Apartment Cleaning',
          description: 'Mopping, vacuuming, kitchen scrubbing, bathroom cleaning, and dusting services.',
          basePrice: 1200.00,
          category: 'cleaner',
          icon: 'cleaner',
        },
        {
          name: 'Custom Carpentry & Furniture Repair',
          description: 'Cabinet fixing, door locks alignment, furniture polishing, and wooden frames setup.',
          basePrice: 800.00,
          category: 'carpenter',
          icon: 'carpenter',
        },
        {
          name: 'AC Installation, Cleaning & Gas Refill',
          description: 'Splits AC servicing, filter cleaning, cooling diagnostics, and installation assistance.',
          basePrice: 1500.00,
          category: 'ac_technician',
          icon: 'ac_technician',
        },
        {
          name: 'Interior & Exterior House Painting',
          description: 'Room wall painting, waterproofing base coats, textures, and ceiling painting.',
          basePrice: 2500.00,
          category: 'painter',
          icon: 'painter',
        },
        {
          name: 'Auto Mobile & Engine Maintenance',
          description: 'Car battery jumps, spark plug replacement, oil changes, and roadside mechanics.',
          basePrice: 1800.00,
          category: 'mechanic',
          icon: 'mechanic',
        },
        {
          name: 'Garden Maintenance & Lawn Care',
          description: 'Mowing, pruning, seasonal planting, and outdoor space upkeep for homes and villas.',
          basePrice: 1400.00,
          category: 'gardener',
          icon: 'gardener',
        },
        {
          name: 'Appliance Repair & Installation',
          description: 'Repairing washing machines, refrigerators, ovens, and other household appliances.',
          basePrice: 1700.00,
          category: 'appliance_repair',
          icon: 'appliance_repair',
        },
        {
          name: 'Pest Control & Termite Treatment',
          description: 'Sanitizing kitchens, eliminating pests, and preventing future infestations in your home.',
          basePrice: 2200.00,
          category: 'pest_control',
          icon: 'pest_control',
        },
        {
          name: 'Home Security & CCTV Setup',
          description: 'Doorbell cams, monitoring systems, alarm setups, and security checks for safer homes.',
          basePrice: 2800.00,
          category: 'security',
          icon: 'security',
        },
        {
          name: 'Laundry & Dry Cleaning Care',
          description: 'Wash, fold, stain treatment, and dry-cleaning support for household textile needs.',
          basePrice: 900.00,
          category: 'laundry',
          icon: 'laundry',
        },
      ]);
      console.log('Default services seeded successfully!');
    }

    const monthlyServices = [
      {
        name: 'Monthly Housekeeping & Maid Service',
        description: 'Regular home cleaning and day-to-day household help from a dedicated housekeeper for one month.',
        basePrice: 25000.00,
        billingPeriod: 'monthly',
        category: 'housekeeper',
        icon: 'housekeeper',
      },
      {
        name: 'Monthly Home Cooking',
        description: 'A home cook prepares fresh daily meals based on your household routine for one month.',
        basePrice: 30000.00,
        billingPeriod: 'monthly',
        category: 'home_cook',
        icon: 'home_cook',
      },
      {
        name: 'Monthly Laundry & Ironing',
        description: 'Regular washing, folding, and ironing support scheduled throughout the month.',
        basePrice: 10000.00,
        billingPeriod: 'monthly',
        category: 'laundry',
        icon: 'laundry',
      },
      {
        name: 'Monthly Garden Maintenance',
        description: 'Scheduled lawn care, watering, pruning, and garden upkeep throughout the month.',
        basePrice: 12000.00,
        billingPeriod: 'monthly',
        category: 'gardener',
        icon: 'gardener',
      },
    ];

    for (const service of monthlyServices) {
      await Service.findOrCreate({
        where: { name: service.name },
        defaults: service,
      });
    }

    await Service.findOrCreate({
      where: { name: 'Moving & Shifting Service' },
      defaults: {
        name: 'Moving & Shifting Service',
        description: 'Packing, loading, transporting, and unloading household belongings.',
        basePrice: 3000,
        billingPeriod: 'per_job',
        category: 'moving',
        icon: 'moving',
      },
    });

    const services = await Service.findAll();
    for (const service of services) {
      if (service.configurationVersion > 0) continue;
      const configuration = getDefaultServiceConfiguration(service.category, service.basePrice);
      service.options = configuration.options;
      service.addOns = configuration.addOns;
      service.pricingRules = configuration.pricingRules;
      service.configurationVersion = 1;
      await service.save();
    }
  } catch (error) {
    console.error('Error seeding default services:', error);
    throw error;
  }
};
