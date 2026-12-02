import React, { useEffect, useState } from 'react';
import { MapContainer, TileLayer, Marker, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import { getSocket } from '../services/socket.js';

// Custom Customer Icon (Home)
const customerIcon = L.divIcon({
  html: `
    <div class="flex items-center justify-center bg-primary-600 text-white w-8 h-8 rounded-full border-2 border-white shadow-xl">
      <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1-1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"/>
      </svg>
    </div>
  `,
  className: 'custom-leaflet-customer',
  iconSize: [32, 32],
  iconAnchor: [16, 16],
});

// Custom Provider Icon (Worker with Pulse Animation)
const providerIcon = L.divIcon({
  html: `
    <div class="relative flex items-center justify-center bg-yellow-500 text-dark-950 w-8 h-8 rounded-full border-2 border-white shadow-xl animate-pulse">
      <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"/>
      </svg>
      <span class="absolute -top-1 -right-1 flex h-3 w-3">
        <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-yellow-400 opacity-75"></span>
        <span class="relative inline-flex rounded-full h-3 w-3 bg-yellow-500"></span>
      </span>
    </div>
  `,
  className: 'custom-leaflet-provider',
  iconSize: [32, 32],
  iconAnchor: [16, 16],
});

// Fit map bounds to show both customer and provider coordinates
const MapBoundsFitter = ({ points }) => {
  const map = useMap();
  useEffect(() => {
    if (points && points.length > 0 && points.every(p => p[0] && p[1])) {
      map.fitBounds(points, { padding: [50, 50], maxZoom: 15 });
    }
  }, [points, map]);
  return null;
};

const LiveTracker = ({ bookingId, customerLat, customerLng, initialProviderLat, initialProviderLng }) => {
  const [providerPos, setProviderPos] = useState([initialProviderLat, initialProviderLng]);
  const [eta, setEta] = useState(null);

  useEffect(() => {
    // Set initial position
    setProviderPos([initialProviderLat, initialProviderLng]);

    const socket = getSocket();
    if (!socket) return;

    // Join room for this booking
    socket.emit('trackBooking', bookingId);
    console.log(`Tracking booking: ${bookingId}`);

    // Listen for live location updates
    socket.on('locationUpdated', (data) => {
      console.log('Location update received via Socket.io:', data);
      if (data.lat && data.lng) {
        setProviderPos([data.lat, data.lng]);
        setEta(data.eta);
      }
    });

    return () => {
      socket.emit('untrackBooking', bookingId);
      socket.off('locationUpdated');
    };
  }, [bookingId, initialProviderLat, initialProviderLng]);

  const customerPos = [customerLat, customerLng];
  const pathCoordinates = [providerPos, customerPos];

  return (
    <div className="flex flex-col gap-4 font-sans">
      <div className="flex justify-between items-center bg-dark-900 border border-white/5 p-4 rounded-xl">
        <div>
          <h3 className="text-sm font-semibold text-white">Live Tracking Provider</h3>
          <p className="text-xs text-dark-300">Tracking matching provider on route to customer location</p>
        </div>
        {eta !== null && (
          <div className="bg-primary-500/10 border border-primary-500/20 text-primary-400 font-semibold px-4 py-2 rounded-xl text-sm flex flex-col items-center">
            <span className="text-[10px] uppercase font-bold text-dark-300">ETA</span>
            <span>{eta} mins</span>
          </div>
        )}
      </div>

      <div className="h-[400px] w-full rounded-2xl overflow-hidden border border-white/10 shadow-lg">
        <MapContainer
          center={customerPos}
          zoom={14}
          scrollWheelZoom={true}
          className="h-full w-full"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          {/* Customer pin */}
          <Marker position={customerPos} icon={customerIcon} />

          {/* Provider pin */}
          {providerPos[0] && providerPos[1] && (
            <Marker position={providerPos} icon={providerIcon} />
          )}

          {/* Connect customer and provider with an elegant blue dashed polyline */}
          {providerPos[0] && providerPos[1] && (
            <Polyline
              positions={pathCoordinates}
              pathOptions={{
                color: '#699eff',
                weight: 4,
                dashArray: '8, 8',
                opacity: 0.8
              }}
            />
          )}

          <MapBoundsFitter points={pathCoordinates} />
        </MapContainer>
      </div>
    </div>
  );
};

export default LiveTracker;
