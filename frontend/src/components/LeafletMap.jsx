import React, { useEffect, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, useMapEvents, useMap } from 'react-leaflet';
import L from 'leaflet';
import { LocateFixed, LoaderCircle } from 'lucide-react';

// Custom home icon using raw SVG
const customMarkerIcon = L.divIcon({
  html: `
    <div class="flex items-center justify-center bg-primary-600 text-white w-8 h-8 rounded-full border-2 border-white shadow-xl hover:scale-110 transition-transform">
      <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/>
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"/>
      </svg>
    </div>
  `,
  className: 'custom-leaflet-marker',
  iconSize: [32, 32],
  iconAnchor: [16, 32],
});

// Sync map center if parent state changes
const RecenterMap = ({ center, zoom }) => {
  const map = useMap();
  useEffect(() => {
    map.setView(center, zoom);
  }, [center, map, zoom]);
  return null;
};

// Listen for clicks on the map to set a new position
const MapEvents = ({ onLocationSelect }) => {
  useMapEvents({
    click(e) {
      onLocationSelect(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
};

const LeafletMap = ({ lat, lng, onChange, readonly = false }) => {
  const hasLocation = Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) && lat !== null && lng !== null && lat !== '' && lng !== '';
  const position = hasLocation ? [Number(lat), Number(lng)] : [33.6844, 73.0479];
  const [isResolvingAddress, setIsResolvingAddress] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [addressError, setAddressError] = useState('');
  const [gpsAccuracy, setGpsAccuracy] = useState(null);
  const reverseGeocodeRequest = useRef(0);

  const resolveLocation = async (selectedLat, selectedLng, accuracy = null) => {
    if (readonly) return;

    const requestId = reverseGeocodeRequest.current + 1;
    reverseGeocodeRequest.current = requestId;
    setAddressError('');
    setGpsAccuracy(accuracy);
    onChange?.(selectedLat, selectedLng);
    setIsResolvingAddress(true);

    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${selectedLat}&lon=${selectedLng}&zoom=18&addressdetails=1`,
        { headers: { 'Accept-Language': 'en' } },
      );

      if (!response.ok) {
        throw new Error(`Reverse geocoding failed with status ${response.status}`);
      }

      const result = await response.json();
      if (requestId !== reverseGeocodeRequest.current) return;
      if (!result.display_name) {
        throw new Error('No address was found for this location');
      }

      onChange?.(selectedLat, selectedLng, result.display_name);
    } catch (error) {
      if (requestId !== reverseGeocodeRequest.current) return;
      console.error('Failed to resolve map location to an address:', error);
      setAddressError('Could not find an address for this location. Enter it manually.');
    } finally {
      if (requestId === reverseGeocodeRequest.current) {
        setIsResolvingAddress(false);
      }
    }
  };

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setAddressError('Location is not supported by this browser. Choose a point on the map instead.');
      return;
    }

    setIsLocating(true);
    setAddressError('');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        resolveLocation(coords.latitude, coords.longitude, coords.accuracy);
        setIsLocating(false);
      },
      (error) => {
        const messages = {
          1: 'Location permission was denied. Allow access or choose a point on the map.',
          2: 'Your location could not be determined. Try again or choose a point on the map.',
          3: 'Finding your location timed out. Try again or choose a point on the map.',
        };
        setAddressError(messages[error.code] || 'Could not access your location. Choose a point on the map instead.');
        setIsLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  };

  return (
    <div className="relative isolate h-72 w-full overflow-hidden rounded-2xl border border-white/10 shadow-lg">
      <MapContainer
        center={position}
        zoom={13}
        scrollWheelZoom={true}
        className="h-full w-full"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {hasLocation && <Marker position={position} icon={customMarkerIcon} />}
        {!readonly && <MapEvents onLocationSelect={resolveLocation} />}
        <RecenterMap center={position} zoom={hasLocation ? 17 : 13} />
      </MapContainer>
      {!readonly && (
        <>
          <button
            type="button"
            onClick={handleUseCurrentLocation}
            disabled={isLocating}
            className="absolute top-3 right-3 z-[400] flex items-center gap-2 bg-dark-900/95 border border-white/10 text-white text-xs font-semibold px-3 py-2 rounded-lg shadow-lg hover:bg-dark-800 disabled:opacity-60"
          >
            {isLocating ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4 text-primary-400" />}
            {isLocating ? 'Locating...' : 'Use my current location'}
          </button>
          <div
            role={addressError ? 'alert' : 'status'}
            className="absolute bottom-3 left-3 right-3 z-[400] bg-dark-900/90 border border-white/10 text-[10px] text-dark-200 px-3 py-1.5 rounded-lg shadow-lg pointer-events-none"
          >
            {isResolvingAddress
              ? 'Finding the address for this location...'
              : addressError || (hasLocation
                ? `Selected: ${Number(lat).toFixed(6)}, ${Number(lng).toFixed(6)}${gpsAccuracy === null ? '' : ` · GPS accuracy ±${Math.round(gpsAccuracy)} m`}`
                : 'Use current location or click the map to choose a precise location')}
          </div>
        </>
      )}
    </div>
  );
};

export default LeafletMap;
