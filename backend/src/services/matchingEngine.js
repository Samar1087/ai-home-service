import { User } from '../models/index.js';

// Haversine formula to compute distance in km
export function getHaversineDistance(lat1, lon1, lat2, lon2) {
  const coordinates = [lat1, lon1, lat2, lon2];
  if (coordinates.some((coordinate) => (
    coordinate === null || coordinate === undefined || !Number.isFinite(Number(coordinate))
  ))) {
    return Infinity;
  }
  const R = 6371; // Earth's radius in km
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) *
      Math.cos(lat2 * (Math.PI / 180)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * AI Matching Engine
 * Returns a sorted list of matched providers with details
 */
export async function matchProviderForBooking(booking, category, options = {}) {
  // 1. Retrieve all active, online providers
  const providers = await User.findAll({
    where: {
      role: 'provider',
      status: 'active',
      availability: true,
    },
  });

  const rejectedSet = new Set(booking.rejectedProviderIds || []);
  const requestedMaxDistance = Number(booking.maxDistanceKm || options.maxDistanceKm || 20);
  const scoredProviders = [];

  for (const provider of providers) {
    if (rejectedSet.has(provider.id)) {
      continue;
    }

    // 2. Check if the provider has the required skill category
    if (!provider.skills || !provider.skills.includes(category)) {
      continue;
    }

    // 3. Distance Score using dynamic service/provider radius
    const providerMaxRadius = Number(provider.serviceRadiusKm || 20);
    const effectiveRadius = Math.max(1, Math.min(requestedMaxDistance, providerMaxRadius));
    const distance = getHaversineDistance(booking.lat, booking.lng, provider.lat, provider.lng);
    if (!Number.isFinite(distance) || distance > effectiveRadius) {
      continue;
    }
    const distanceScore = Math.max(0, 1 - distance / effectiveRadius);

    const requiredSkills = booking.requiredSkills || [];
    const requiredEquipment = booking.requiredEquipment || [];
    const providerSkills = [...(provider.skills || []), ...(provider.specializedSkills || [])];
    const skillMatches = requiredSkills.filter((skill) => providerSkills.includes(skill)).length;
    const equipmentMatches = requiredEquipment.filter((equipment) => provider.equipment?.includes(equipment)).length;
    const expertiseScore = requiredSkills.length ? skillMatches / requiredSkills.length : 1;
    const equipmentScore = requiredEquipment.length ? equipmentMatches / requiredEquipment.length : 1;
    const sizeScore = booking.jobSize && provider.maxJobSize != null
      ? Math.min(1, provider.maxJobSize / booking.jobSize)
      : 1;
    const manpowerScore = (provider.manpower || 1) >= (booking.manpowerRequired || 1) ? 1 : 0;
    const complexity = Number(booking.jobComplexity || 0);

    // Rating Score (normalized 1.0 - 5.0)
    const ratingScore = (provider.rating || 5.0) / 5.0;

    // Experience is weighted more heavily for complex jobs.
    const experienceScore = Math.min(1.0, (provider.experience || 0) / Math.max(10, complexity * 2));
    const estimatedAmount = Number(booking.estimatedAmount || 0);
    const priceScore = !estimatedAmount || (provider.minJobPrice == null && provider.maxJobPrice == null)
      ? 1
      : (provider.minJobPrice == null || estimatedAmount >= provider.minJobPrice)
        && (provider.maxJobPrice == null || estimatedAmount <= provider.maxJobPrice)
        ? 1
        : 0.25;

    const score = (0.3 * distanceScore)
      + (0.2 * ratingScore)
      + (0.15 * experienceScore)
      + (0.15 * expertiseScore)
      + (0.05 * equipmentScore)
      + (0.05 * sizeScore)
      + (0.05 * manpowerScore)
      + (0.05 * priceScore);

    scoredProviders.push({
      provider,
      distance: parseFloat(distance.toFixed(2)),
      scores: {
        distanceScore: parseFloat(distanceScore.toFixed(3)),
        ratingScore: parseFloat(ratingScore.toFixed(3)),
        experienceScore: parseFloat(experienceScore.toFixed(3)),
        expertiseScore: parseFloat(expertiseScore.toFixed(3)),
        equipmentScore: parseFloat(equipmentScore.toFixed(3)),
        sizeScore: parseFloat(sizeScore.toFixed(3)),
        manpowerScore: parseFloat(manpowerScore.toFixed(3)),
        priceScore: parseFloat(priceScore.toFixed(3)),
        totalScore: parseFloat(score.toFixed(3)),
      },
    });
  }

  // Sort providers by totalScore in descending order
  scoredProviders.sort((a, b) => b.scores.totalScore - a.scores.totalScore);

  return scoredProviders;
}

export async function getNearbyProvidersForService(category, lat, lng, maxDistanceKm = 20) {
  const providers = await matchProviderForBooking({ lat, lng, maxDistanceKm }, category, { maxDistanceKm });

  return providers
    .filter(({ distance }) => Number.isFinite(distance))
    .sort((a, b) => a.distance - b.distance);
}
