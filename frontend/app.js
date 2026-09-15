/**
 * RoutePulse | Smart Logistics & Disaster Route Tracker
 * --------------------------------------------------
 * Northeast India Corridor MVP (Guwahati - Shillong - Silchar)
 * Decoupled JavaScript Architecture ready for REST API / Flask Backend integration.
 */

// ==========================================================================
// 1. Decoupled Mock Dataset (REST API Ready)
// ==========================================================================
const MOCK_DATA = {
  hubs: {
    origin: {
      lat: 26.1445,
      lng: 91.7362,
      name: "Guwahati Logistics Hub (Depot-01)",
      city: "Guwahati",
      type: "Origin Hub"
    },
    destination: {
      lat: 24.8333,
      lng: 92.7789,
      name: "Silchar Cargo Terminal (Barak Valley)",
      city: "Silchar",
      type: "Destination Hub"
    },
    waypoint: {
      lat: 25.5788,
      lng: 91.8933,
      name: "Shillong Transit Station",
      city: "Shillong",
      type: "Waypoint Hub"
    }
  },

  // Real Road Geometries (NH-6 & NH-27) Snapped 100% to OpenStreetMap Road Network
  primaryRoute: typeof REAL_ROUTE_GEOMETRY !== 'undefined' ? REAL_ROUTE_GEOMETRY.primary : [
    [26.1445, 91.7362], [25.5788, 91.8933], [25.4500, 92.2000], [25.1800, 92.3600], [24.8333, 92.7789]
  ],

  alternateRoute: typeof REAL_ROUTE_GEOMETRY !== 'undefined' ? REAL_ROUTE_GEOMETRY.alternate : [
    [26.1445, 91.7362], [26.3400, 92.6800], [25.8800, 92.9800], [25.1700, 93.0200], [24.8333, 92.7789]
  ],

  // Sonapur Tunnel Disruption Hazard Zone on NH-6
  blockageZone: {
    id: "ALT-01",
    lat: 25.1800,
    lng: 92.3600,
    title: "Sonapur Tunnel Landslide (NH-6 Km 142)",
    severity: "Blocked",
    riskScore: 86,
    cause: "Torrential 160mm monsoon rain on steep 45° shale soil slopes",
    statusText: "NH-6 Impassable - Both Lanes Blocked"
  },

  // Active Dispatch Delivery Vehicles
  vehicles: [
    {
      id: "TRK-201",
      driver: "Ramesh Sharma",
      cargo: "Medicine & Vaccine Supplies",
      speed: "38 km/h",
      routeType: "primary",
      currentStep: 600,
      status: "Delayed",
      lat: 25.4500,
      lng: 92.2000
    },
    {
      id: "TRK-202",
      driver: "Biren Gogoi",
      cargo: "Perishable Relief Food",
      speed: "54 km/h",
      routeType: "primary",
      currentStep: 250,
      status: "On Time",
      lat: 25.9000,
      lng: 91.8800
    },
    {
      id: "TRK-203",
      driver: "Subhash Roy",
      cargo: "Heavy Relief Machinery",
      speed: "46 km/h",
      routeType: "alternate",
      currentStep: 450,
      status: "Diverted",
      lat: 25.8800,
      lng: 92.9800
    }
  ],

  // Real-time Alerts Feed
  alerts: [
    {
      id: "ALT-01",
      timestamp: "03:45 AM",
      road: "Sonapur Tunnel (NH-6 Km 142)",
      severity: "Blocked",
      desc: "Severe landslide & mudslide debris across 60m highway stretch. Complete road blockage."
    },
    {
      id: "ALT-02",
      timestamp: "02:15 AM",
      road: "Jaintia Hills Sector (NH-6)",
      severity: "High Delay",
      desc: "Flash flood waterlogging near Jowai crossing. Single-lane emergency traffic only."
    }
  ],

  // ML Terrain Weights
  terrainWeights: {
    ghat: 0.38,
    valley: 0.28,
    plain: 0.14
  }
};

// ==========================================================================
// 2. Application Global State
// ==========================================================================
const state = {
  isInitialized: false,
  map: null,
  layers: {
    primaryPolyline: null,
    alternatePolyline: null,
    vehicleMarkers: {},
    hazardMarkers: [],
    hubMarkers: []
  },
  simulation: {
    isRunning: false,
    intervalId: null,
    speedMs: 1500
  },
  activeRouteMode: "alternate", // "primary" or "alternate"
  pickLocationMode: false,
  isFullMap: false
};

// ==========================================================================
// 3. Initialization & Setup
// ==========================================================================
function initApp() {
  if (state.isInitialized) {
    if (state.map) setTimeout(() => state.map.invalidateSize(), 100);
    return;
  }
  state.isInitialized = true;

  initUIEventListeners();
  renderFleetList();
  renderCargoSelectOptions();
  renderAlertsFeed();
  updateDashboardMetrics();

  try {
    initMap();
    initMapLayers();
  } catch (err) {
    console.error("Map layer setup warning:", err);
  }

  runMLPrediction(); // Initial prediction run

  setTimeout(() => {
    if (state.map) state.map.invalidateSize();
  }, 250);
}

document.addEventListener("DOMContentLoaded", initApp);
window.addEventListener("load", () => {
  initApp();
  setTimeout(() => {
    if (state.map) state.map.invalidateSize();
  }, 400);
});

// ==========================================================================
// 4. Leaflet Map Engine Setup (Northeast Region)
// ==========================================================================
function initMap() {
  if (state.map) {
    setTimeout(() => state.map.invalidateSize(), 100);
    return;
  }
  const mapEl = document.getElementById("map");
  if (!mapEl || typeof L === "undefined") return;

  state.map = L.map("map", {
    center: [25.60, 92.20],
    zoom: 8,
    zoomControl: false
  });

  L.control.zoom({ position: "topleft" }).addTo(state.map);

  // OpenStreetMap HOT Map Tiles (No 403 blocks, No API Key Required, Clean & Sharp)
  L.tileLayer("https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, Tiles style by <a href="https://www.hotosm.org/">HOT</a>'
  }).addTo(state.map);

  // Click listener for "Pick Location on Map" in incident reporter modal
  state.map.on("click", (e) => {
    if (state.pickLocationMode) {
      const { lat, lng } = e.latlng;
      document.getElementById("incLat").value = lat.toFixed(4);
      document.getElementById("incLng").value = lng.toFixed(4);
      
      const landmarkInput = document.getElementById("incLandmark");
      if (!landmarkInput.value) {
        landmarkInput.value = `Pinned Location [${lat.toFixed(4)}, ${lng.toFixed(4)}]`;
      }

      state.pickLocationMode = false;
      document.getElementById("map").style.cursor = "default";
      showToast("Coordinates picked from map!", "success");
      openReportModal();
    }
  });

  setTimeout(() => {
    if (state.map) state.map.invalidateSize();
  }, 200);
}

function initMapLayers() {
  if (!state.map || state.layers.primaryPolyline) return;
  // 1. Primary Polyline (NH-6 Hilly Corridor - Red Dashed for Disruption)
  state.layers.primaryPolyline = L.polyline(MOCK_DATA.primaryRoute, {
    color: "#ef4444",
    weight: 5,
    opacity: 0.85,
    dashArray: "10, 8"
  }).addTo(state.map);

  state.layers.primaryPolyline.bindTooltip("Primary Corridor: NH-6 (Guwahati - Shillong - Silchar)", {
    sticky: true
  });

  // 2. Alternate Polyline (NH-27 East-West Bypass - Solid Green)
  state.layers.alternatePolyline = L.polyline(MOCK_DATA.alternateRoute, {
    color: "#10b981",
    weight: 5,
    opacity: 0.9
  }).addTo(state.map);

  state.layers.alternatePolyline.bindTooltip("Alternate Bypass: NH-27 (Nagaon - Haflong Corridor)", {
    sticky: true
  });

  // 3. Logistics Hub Markers
  const originPin = createPinIcon("pin-hub", "fa-warehouse");
  const destPin = createPinIcon("pin-dest", "fa-truck-loading");

  const originMarker = L.marker([MOCK_DATA.hubs.origin.lat, MOCK_DATA.hubs.origin.lng], { icon: originPin })
    .addTo(state.map)
    .bindPopup(createHubPopup(MOCK_DATA.hubs.origin));

  const destMarker = L.marker([MOCK_DATA.hubs.destination.lat, MOCK_DATA.hubs.destination.lng], { icon: destPin })
    .addTo(state.map)
    .bindPopup(createHubPopup(MOCK_DATA.hubs.destination));

  state.layers.hubMarkers.push(originMarker, destMarker);

  // 4. Hazard Markers (Red Blocked Zone & Yellow High Delay Zone)
  const hazardPinRed = createPinIcon("pin-hazard", "fa-triangle-exclamation");
  const blockageMarker = L.marker([MOCK_DATA.blockageZone.lat, MOCK_DATA.blockageZone.lng], { icon: hazardPinRed })
    .addTo(state.map)
    .bindPopup(createHazardPopup(MOCK_DATA.blockageZone));
  blockageMarker.alertId = "ALT-01";

  const hazardPinAmber = createPinIcon("pin-amber", "fa-cloud-showers-water");
  const jaintiaMarker = L.marker([25.4500, 92.2000], { icon: hazardPinAmber })
    .addTo(state.map)
    .bindPopup(createHazardPopup({
      id: "ALT-02",
      title: "Jaintia Hills Sector (NH-6)",
      severity: "High Delay",
      cause: "Flash flood waterlogging near Jowai crossing. Single-lane emergency traffic only.",
      statusText: "NH-6 High Delay - Single Lane Active",
      riskScore: 62
    }));
  jaintiaMarker.alertId = "ALT-02";

  state.layers.hazardMarkers.push(blockageMarker, jaintiaMarker);

  // 5. Initial Vehicle Markers
  renderVehicleMarkers();
}

function createPinIcon(cssClass, iconClass) {
  return L.divIcon({
    className: "custom-div-icon",
    html: `<div class="marker-pin ${cssClass}"><i class="fa-solid ${iconClass}"></i></div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 34],
    popupAnchor: [0, -30]
  });
}

function createVehicleIcon(status, vehicleId) {
  let statusClass = "";
  if (status === "Diverted") statusClass = "status-diverted";
  if (status === "Delayed") statusClass = "status-delayed";

  const tagLabel = vehicleId ? `<span class="vehicle-tag">${vehicleId}</span>` : '';

  return L.divIcon({
    className: "custom-div-icon",
    html: `<div class="vehicle-marker-box ${statusClass}"><i class="fa-solid fa-truck"></i>${tagLabel}</div>`,
    iconSize: [40, 40],
    iconAnchor: [20, 20],
    popupAnchor: [0, -22]
  });
}

function createHubPopup(hub) {
  return `
    <div class="popup-card">
      <div class="popup-header">
        <span class="popup-title">${hub.name}</span>
        <span class="badge badge-teal">${hub.type}</span>
      </div>
      <div class="popup-row"><span>Location:</span> <span>${hub.city}</span></div>
      <div class="popup-row"><span>Status:</span> <span class="text-green">Operational</span></div>
    </div>
  `;
}

function createHazardPopup(hazard) {
  const alertId = hazard.id || "ALT-01";
  const isGreen = hazard.severity === "Minor Risk" || hazard.severity === "Caution";
  const isYellow = hazard.severity === "High Delay";
  
  const badgeClass = isGreen ? "badge-green" : isYellow ? "badge-amber" : "badge-red";
  const titleClass = isGreen ? "text-green" : isYellow ? "text-amber" : "text-red";
  const displaySev = isGreen ? "MINOR RISK" : hazard.severity.toUpperCase();

  return `
    <div class="popup-card">
      <div class="popup-header">
        <span class="popup-title ${titleClass}">${hazard.title}</span>
        <span class="badge ${badgeClass}">${displaySev}</span>
      </div>
      <div class="popup-row"><span>Root Cause:</span> <span>${hazard.cause}</span></div>
      <div class="popup-row"><span>Corridor Status:</span> <span class="${titleClass}">${hazard.statusText}</span></div>
      ${hazard.riskScore ? `<div class="popup-row"><span>Disruption Risk:</span> <span class="${titleClass}">${hazard.riskScore}%</span></div>` : ''}
      <button class="btn btn-success btn-sm btn-full mt-2" onclick="removeIncident('${alertId}')">
        <i class="fa-solid fa-circle-check"></i> Clear & Resolve Hazard
      </button>
    </div>
  `;
}

function createVehiclePopup(v) {
  return `
    <div class="popup-card">
      <div class="popup-header">
        <span class="popup-title">Fleet ${v.id}</span>
        <span class="badge ${v.status === 'On Time' ? 'badge-green' : v.status === 'Diverted' ? 'badge-teal' : 'badge-red'}">${v.status}</span>
      </div>
      <div class="popup-row"><span>Driver:</span> <span>${v.driver}</span></div>
      <div class="popup-row"><span>Cargo Payload:</span> <span>${v.cargo}</span></div>
      <div class="popup-row"><span>Telemetry Speed:</span> <span>${v.speed}</span></div>
      <div class="popup-row"><span>Active Corridor:</span> <span>${v.routeType === 'primary' ? 'NH-6 Hilly Pass' : 'NH-27 Alternate Bypass'}</span></div>
    </div>
  `;
}

function renderVehicleMarkers() {
  if (!state.map || !MOCK_DATA.vehicles) return;

  MOCK_DATA.vehicles.forEach((v, index) => {
    let lat = (typeof v.lat === "number" && !isNaN(v.lat)) ? v.lat : 26.1445;
    let lng = (typeof v.lng === "number" && !isNaN(v.lng)) ? v.lng : 91.7362;

    // Check spatial overlap with previously rendered vehicles
    let duplicateCount = 0;
    for (let i = 0; i < index; i++) {
      const other = MOCK_DATA.vehicles[i];
      if (typeof other.lat === "number" && !isNaN(other.lat) && typeof other.lng === "number" && !isNaN(other.lng)) {
        const dist = Math.hypot(lat - other.lat, lng - other.lng);
        if (dist < 0.015) {
          duplicateCount++;
        }
      }
    }

    // Apply offset for overlapping vehicles
    if (duplicateCount > 0) {
      const angle = (duplicateCount * Math.PI) / 3;
      lat += Math.sin(angle) * 0.008;
      lng += Math.cos(angle) * 0.008;
    }

    try {
      let marker = state.layers.vehicleMarkers[v.id];

      if (!marker) {
        const icon = createVehicleIcon(v.status, v.id);
        marker = L.marker([lat, lng], { icon: icon })
          .addTo(state.map)
          .bindPopup(createVehiclePopup(v));
        marker.currentStatus = v.status;
        state.layers.vehicleMarkers[v.id] = marker;
      } else {
        marker.setLatLng([lat, lng]);
        if (marker.currentStatus !== v.status) {
          marker.setIcon(createVehicleIcon(v.status, v.id));
          marker.currentStatus = v.status;
        }
        if (marker.isPopupOpen()) {
          marker.getPopup().setContent(createVehiclePopup(v));
        }
      }
    } catch (markerErr) {
      console.warn("Marker creation skipped for vehicle:", v.id, markerErr);
    }
  });
}

// ==========================================================================
// 5. Vehicle Simulation Engine
// ==========================================================================
function toggleSimulation() {
  state.simulation.isRunning = !state.simulation.isRunning;

  const simToggleBtn = document.getElementById("simToggleBtn");
  if (!simToggleBtn) return;

  if (state.simulation.isRunning) {
    simToggleBtn.innerHTML = `<i class="fa-solid fa-pause"></i> <span id="simBtnText">Pause Simulation</span>`;
    simToggleBtn.className = "btn btn-amber btn-sim";
    
    if (state.simulation.intervalId) {
      clearInterval(state.simulation.intervalId);
    }
    state.simulation.intervalId = setInterval(stepVehicleSimulation, state.simulation.speedMs);
    showToast("Vehicle telemetry simulation active", "success");
  } else {
    simToggleBtn.innerHTML = `<i class="fa-solid fa-play"></i> <span id="simBtnText">Start Simulation</span>`;
    simToggleBtn.className = "btn btn-primary btn-sim";

    if (state.simulation.intervalId) {
      clearInterval(state.simulation.intervalId);
      state.simulation.intervalId = null;
    }
    showToast("Vehicle simulation paused", "info");
  }
}

function stepVehicleSimulation() {
  MOCK_DATA.vehicles.forEach(v => {
    const route = (v.routeType === "alternate" || v.routeType === "alternateRoute") ? MOCK_DATA.alternateRoute : MOCK_DATA.primaryRoute;
    if (!route || !route.length) return;
    
    if (typeof v.currentStep !== "number" || isNaN(v.currentStep)) {
      v.currentStep = findClosestRouteStep(v.lat || 26.1445, v.lng || 91.7362, route);
    }
    
    // Step size for high-resolution road geometry
    const stepSize = route.length > 500 ? 15 : 1;
    v.currentStep = Math.floor((v.currentStep + stepSize) % route.length);
    
    const pos = route[v.currentStep];
    if (pos && typeof pos[0] === "number" && typeof pos[1] === "number") {
      v.lat = pos[0];
      v.lng = pos[1];
    } else {
      v.currentStep = 0;
      const fallbackPos = route[0];
      if (fallbackPos) {
        v.lat = fallbackPos[0];
        v.lng = fallbackPos[1];
      }
    }

    // Check proximity to blockage zone
    if (v.routeType === "primary") {
      const distToBlockage = Math.hypot(v.lat - MOCK_DATA.blockageZone.lat, v.lng - MOCK_DATA.blockageZone.lng);
      if (distToBlockage < 0.05) {
        v.status = "Delayed";
      } else if (v.status === "Delayed") {
        v.status = "On Time";
      }
    } else {
      v.status = "Diverted";
    }
  });

  renderVehicleMarkers();
  renderFleetList();
}

// ==========================================================================
// 6. ML Disruption Risk Scoring & Explanation Engine
// ==========================================================================
function runMLPrediction() {
  const routeChoice = document.getElementById("mlRouteSelect").value;
  const rainfall = parseInt(document.getElementById("mlRainfall").value, 10);
  const terrainKey = document.getElementById("mlTerrain").value;

  const terrainWeight = MOCK_DATA.terrainWeights[terrainKey] || 0.38;
  const baseVulnerability = routeChoice === "primary" ? 40 : 10;

  let riskScore = Math.min(100, Math.round(baseVulnerability + (rainfall * terrainWeight)));

  const gaugeFill = document.getElementById("mlGaugeFill");
  const scoreVal = document.getElementById("mlScoreVal");
  const riskBadge = document.getElementById("mlRiskBadge");
  const resultCard = document.getElementById("mlResultCard");
  const threatText = document.getElementById("mlThreatText");
  const recText = document.getElementById("mlRecText");
  const explanationText = document.getElementById("mlExplanationText");

  scoreVal.textContent = `${riskScore}%`;
  gaugeFill.style.width = `${riskScore}%`;

  resultCard.classList.remove("risk-low", "risk-med", "risk-high");

  if (riskScore < 35) {
    resultCard.classList.add("risk-low");
    riskBadge.className = "badge badge-green";
    riskBadge.textContent = "CLEAR / LOW RISK";
    threatText.textContent = "Corridor clear. Normal movement anticipated.";
    recText.textContent = "Maintain primary route. No diversion necessary.";
    explanationText.textContent = `Light rainfall (${rainfall}mm) combined with stable terrain results in minimal soil erosion and safe transit conditions.`;
  } else if (riskScore < 70) {
    resultCard.classList.add("risk-med");
    riskBadge.className = "badge badge-amber";
    riskBadge.textContent = "HIGH WATERLOGGING RISK";
    threatText.textContent = "Moderate flash flooding threat at low-lying river passes.";
    recText.textContent = "Proceed with caution. Keep NH-27 alternate bypass on standby.";
    explanationText.textContent = `Monsoon rainfall (${rainfall}mm) in riverine flood basin causes water accumulation near bridge approaches and single-lane delays.`;
  } else {
    resultCard.classList.add("risk-high");
    riskBadge.className = "badge badge-red";
    riskBadge.textContent = "CRITICAL LANDSLIDE RISK";
    threatText.textContent = `Sonapur Tunnel Blockage Highly Probable (${rainfall}mm rainfall in Ghat zone).`;
    recText.textContent = "Divert all active dispatch vehicles via NH-27 Nagaon-Haflong Bypass.";
    explanationText.textContent = `Torrential monsoon rainfall (${rainfall}mm) exceeding saturation thresholds on steep 45° shale soil slopes triggers severe mudslides along Sonapur Tunnel on NH-6.`;
  }

  // Update central metric card & rainfall display
  document.getElementById("metricRiskScore").textContent = `${riskScore}% ${riskScore >= 70 ? 'Critical' : riskScore >= 35 ? 'Moderate' : 'Clear'}`;
  document.getElementById("metricRiskScore").className = `metric-val ${riskScore >= 70 ? 'text-red' : riskScore >= 35 ? 'text-amber' : 'text-green'}`;
  document.getElementById("metricRainfallVal").textContent = `${rainfall} mm`;
}

// ==========================================================================
// 7. Route Switcher & Optimizer Logic
// ==========================================================================
function applyAlternateRoute() {
  state.activeRouteMode = "alternate";

  // Polyline highlighting
  state.layers.primaryPolyline.setStyle({ color: "#ef4444", weight: 3, opacity: 0.5 });
  state.layers.alternatePolyline.setStyle({ color: "#10b981", weight: 7, opacity: 1.0 });

  // Reroute trucks to NH-27
  MOCK_DATA.vehicles.forEach(v => {
    v.routeType = "alternate";
    v.status = "Diverted";
    v.currentStep = Math.floor(MOCK_DATA.alternateRoute.length * 0.3);
    const [lat, lng] = MOCK_DATA.alternateRoute[v.currentStep];
    v.lat = lat;
    v.lng = lng;
  });

  renderVehicleMarkers();
  renderFleetList();
  renderCargoSelectOptions();
  updateDashboardMetrics();
  showToast("NH-27 Alternate Bypass applied to active fleet!", "success");
}

function resetPrimaryRoute() {
  state.activeRouteMode = "primary";

  state.layers.primaryPolyline.setStyle({ color: "#ef4444", weight: 5, opacity: 0.85 });
  state.layers.alternatePolyline.setStyle({ color: "#10b981", weight: 5, opacity: 0.85 });

  MOCK_DATA.vehicles.forEach(v => {
    v.routeType = "primary";
    v.status = "On Time";
    v.currentStep = Math.floor(MOCK_DATA.primaryRoute.length * 0.2);
    const [lat, lng] = MOCK_DATA.primaryRoute[v.currentStep];
    v.lat = lat;
    v.lng = lng;
  });

  renderVehicleMarkers();
  renderFleetList();
  renderCargoSelectOptions();
  updateDashboardMetrics();
  showToast("Fleet reverted to Primary NH-6 Corridor", "info");
}

function renderCargoSelectOptions() {
  const selectEl = document.getElementById("cargoRouteSelect");
  if (!selectEl) return;
  const currentVal = selectEl.value;
  selectEl.innerHTML = "";

  MOCK_DATA.vehicles.forEach(v => {
    const opt = document.createElement("option");
    opt.value = v.id;
    const routeLabel = (v.routeType === "alternate" || v.routeType === "alternateRoute") ? "NH-27 Bypass" : "NH-6 Primary";
    opt.textContent = `${v.id} - ${v.cargo} [Driver: ${v.driver}] (${routeLabel})`;
    selectEl.appendChild(opt);
  });

  if (currentVal && MOCK_DATA.vehicles.some(v => v.id === currentVal)) {
    selectEl.value = currentVal;
  }
}

function assignSelectedCargoRoute(targetRouteType) {
  const selectEl = document.getElementById("cargoRouteSelect");
  if (!selectEl || !selectEl.value) {
    showToast("Please select a cargo / vehicle payload first", "danger");
    return;
  }

  const vehicleId = selectEl.value;
  const v = MOCK_DATA.vehicles.find(item => item.id === vehicleId);
  if (!v) return;

  const targetRoute = targetRouteType === "alternate" ? MOCK_DATA.alternateRoute : MOCK_DATA.primaryRoute;
  
  // Find step on target route closest to vehicle's current position
  let newStep = findClosestRouteStep(v.lat || 26.1445, v.lng || 91.7362, targetRoute);

  // Stagger step position if other trucks are close by on the same route
  const otherVehicleSteps = MOCK_DATA.vehicles
    .filter(other => other.id !== v.id && (other.routeType === targetRouteType))
    .map(other => other.currentStep);

  let attempts = 0;
  while (otherVehicleSteps.some(step => Math.abs(step - newStep) < 70) && attempts < 10) {
    newStep = (newStep + 90) % targetRoute.length;
    attempts++;
  }

  v.routeType = targetRouteType;
  v.currentStep = newStep;
  
  const pos = targetRoute[newStep] || targetRoute[0];
  v.lat = pos[0];
  v.lng = pos[1];

  if (targetRouteType === "alternate") {
    v.status = "Diverted";
  } else {
    const distToBlockage = Math.hypot(v.lat - MOCK_DATA.blockageZone.lat, v.lng - MOCK_DATA.blockageZone.lng);
    v.status = distToBlockage < 0.05 ? "Delayed" : "On Time";
  }

  // Explicitly update marker in state layers
  const marker = state.layers.vehicleMarkers[v.id];
  if (marker) {
    marker.currentStatus = v.status;
    marker.setLatLng([v.lat, v.lng]);
    marker.setIcon(createVehicleIcon(v.status, v.id));
    if (marker.getPopup()) {
      marker.getPopup().setContent(createVehiclePopup(v));
    }
  }

  renderVehicleMarkers();
  renderFleetList();
  renderCargoSelectOptions();
  updateDashboardMetrics();

  // Fly map to vehicle position & trigger visual pulse effect
  if (state.map) {
    state.map.flyTo([v.lat, v.lng], 12, { duration: 0.8 });
  }

  if (marker) {
    const el = marker.getElement();
    if (el) {
      const box = el.querySelector(".vehicle-marker-box");
      if (box) {
        box.classList.add("pulse-assign");
        setTimeout(() => box.classList.remove("pulse-assign"), 2400);
      }
    }
    setTimeout(() => {
      marker.openPopup();
    }, 350);
  }

  const routeName = targetRouteType === "alternate" ? "NH-27 Alternate Bypass" : "Primary NH-6 Corridor";
  showToast(`Cargo '${v.cargo}' (${v.id}) assigned to ${routeName}!`, "success");
}

// ==========================================================================
// 8. User Input Dispatch Panel Handler
// ==========================================================================
function getSourceCoordinates(sourceName) {
  if (sourceName.includes("Shillong")) {
    return { lat: 25.5788, lng: 91.8933 };
  } else if (sourceName.includes("Nagaon")) {
    return { lat: 26.3400, lng: 92.6800 };
  }
  return { lat: 26.1445, lng: 91.7362 }; // Default Guwahati
}

function findClosestRouteStep(lat, lng, route) {
  let minIndex = 0;
  let minDistance = Infinity;
  for (let i = 0; i < route.length; i++) {
    const d = Math.hypot(lat - route[i][0], lng - route[i][1]);
    if (d < minDistance) {
      minDistance = d;
      minIndex = i;
    }
  }
  return minIndex;
}

function handleUserDispatchSubmit(e) {
  e.preventDefault();

  const sourceSelect = document.getElementById("inputSource").value;
  const destinationSelect = document.getElementById("inputDestination").value;
  const preference = document.getElementById("inputPreference").value;
  const vehicleInput = document.getElementById("inputVehicleId");
  const cargoType = document.getElementById("inputCargoType").value;

  // 1. Ensure Unique Vehicle ID
  let rawId = vehicleInput.value.trim();
  if (!rawId) rawId = `TRK-${MOCK_DATA.vehicles.length + 201}`;
  
  let finalVehicleId = rawId;
  let counter = 1;
  while (MOCK_DATA.vehicles.some(v => v.id === finalVehicleId)) {
    const match = rawId.match(/^(.*?)(\d+)$/);
    if (match) {
      const prefix = match[1];
      const num = parseInt(match[2], 10) + counter;
      finalVehicleId = `${prefix}${num}`;
    } else {
      finalVehicleId = `${rawId}-${counter}`;
    }
    counter++;
  }

  // 2. Resolve Route & Start Position
  const isSafest = preference === "Safest" || preference === "Balanced";
  const routeType = isSafest ? "alternate" : "primary";
  const status = isSafest ? "Diverted" : "On Time";
  const targetRoute = routeType === "alternate" ? MOCK_DATA.alternateRoute : MOCK_DATA.primaryRoute;

  const startCoords = getSourceCoordinates(sourceSelect);
  const startStep = findClosestRouteStep(startCoords.lat, startCoords.lng, targetRoute);
  const actualStartPos = targetRoute[startStep] || [startCoords.lat, startCoords.lng];

  const driverInput = document.getElementById("inputDriverName");
  const driverName = driverInput && driverInput.value.trim() ? driverInput.value.trim() : "Assigned Dispatcher";

  const newVehicle = {
    id: finalVehicleId,
    driver: driverName,
    cargo: cargoType,
    speed: "48 km/h",
    routeType: routeType,
    currentStep: startStep,
    status: status,
    lat: actualStartPos[0],
    lng: actualStartPos[1]
  };

  // Push to MOCK_DATA array
  MOCK_DATA.vehicles.push(newVehicle);

  // 3. Render Markers & Fleet List
  if (isSafest && state.activeRouteMode !== "alternate") {
    applyAlternateRoute();
  } else {
    renderVehicleMarkers();
    renderFleetList();
    renderCargoSelectOptions();
    updateDashboardMetrics();
  }

  // 4. Auto-increment Vehicle ID input field for next dispatch
  const matchNext = finalVehicleId.match(/^(.*?)(\d+)$/);
  if (matchNext) {
    const nextNum = parseInt(matchNext[2], 10) + 1;
    vehicleInput.value = `${matchNext[1]}${nextNum}`;
  } else {
    vehicleInput.value = `TRK-${MOCK_DATA.vehicles.length + 201}`;
  }

  // 5. Fly map to newly dispatched truck location and open popup
  state.map.flyTo([actualStartPos[0], actualStartPos[1]], 11, { duration: 1.0 });
  
  setTimeout(() => {
    if (state.layers.vehicleMarkers[finalVehicleId]) {
      state.layers.vehicleMarkers[finalVehicleId].openPopup();
    }
  }, 1100);

  // 6. Prepend alert feed
  const dispatchAlert = {
    id: `ALT-0${MOCK_DATA.alerts.length + 1}`,
    timestamp: "Just Now",
    road: `${sourceSelect} -> ${destinationSelect}`,
    severity: isSafest ? "Minor Risk" : "High Delay",
    desc: `New Dispatch: Vehicle ${finalVehicleId} loaded with ${cargoType} deployed via ${isSafest ? 'NH-27 Bypass' : 'NH-6 Primary'}.`
  };
  MOCK_DATA.alerts.unshift(dispatchAlert);
  renderAlertsFeed();

  showToast(`Vehicle ${finalVehicleId} deployed at ${sourceSelect}! Route: ${isSafest ? 'NH-27 Alternate Bypass' : 'NH-6 Primary'}`, "success");
}

// ==========================================================================
// 9. Full Map Toggle Engine
// ==========================================================================
function toggleFullMap() {
  state.isFullMap = !state.isFullMap;
  const mainContainer = document.getElementById("mainContainer");
  const fullMapToggleBtn = document.getElementById("fullMapToggleBtn");

  if (!fullMapToggleBtn) return;

  if (state.isFullMap) {
    if (mainContainer) mainContainer.classList.add("full-map");
    fullMapToggleBtn.className = "btn btn-teal";
    fullMapToggleBtn.innerHTML = `<i class="fa-solid fa-compress"></i> <span id="fullMapBtnText">Show Dashboard</span>`;
    showToast("Fullscreen map mode activated", "info");
  } else {
    if (mainContainer) mainContainer.classList.remove("full-map");
    fullMapToggleBtn.className = "btn btn-teal";
    fullMapToggleBtn.innerHTML = `<i class="fa-solid fa-expand"></i> <span id="fullMapBtnText">Full Map</span>`;
    showToast("Dashboard telemetry view restored", "info");
  }

  setTimeout(() => { if (state.map) state.map.invalidateSize(); }, 150);
  setTimeout(() => { if (state.map) state.map.invalidateSize(); }, 300);
  setTimeout(() => { if (state.map) state.map.invalidateSize(); }, 450);
}

// ==========================================================================
// 10. Fleet & Alerts Feed Renderer & Metrics Updater
// ==========================================================================
function updateDashboardMetrics() {
  const onTimeCount = MOCK_DATA.vehicles.filter(v => v.status === 'On Time').length;
  const divertedCount = MOCK_DATA.vehicles.filter(v => v.status === 'Diverted').length;
  const delayedCount = MOCK_DATA.vehicles.filter(v => v.status === 'Delayed').length;

  document.getElementById("metricFleetCount").textContent = `${MOCK_DATA.vehicles.length} Trucks`;
  const activeRouteText = state.activeRouteMode === "alternate" ? "NH-27 Alternate Bypass" : "NH-6 Primary Corridor";
  if (document.getElementById("metricActiveRoute")) {
    document.getElementById("metricActiveRoute").textContent = activeRouteText;
  }

  if (document.getElementById("metricOnTimeCount")) {
    document.getElementById("metricOnTimeCount").textContent = `${onTimeCount} ${onTimeCount === 1 ? 'Truck' : 'Trucks'}`;
    document.getElementById("metricDivertedCount").textContent = `${divertedCount} ${divertedCount === 1 ? 'Truck' : 'Trucks'}`;
    document.getElementById("metricDelayedCount").textContent = `${delayedCount} ${delayedCount === 1 ? 'Truck' : 'Trucks'}`;
  }

  const blockedEl = document.getElementById("metricBlockedHighways");
  if (blockedEl) {
    const blockedAlerts = MOCK_DATA.alerts.filter(a => a.severity === "Blocked");
    if (blockedAlerts.length > 0) {
      const roadText = blockedAlerts[0].road;
      blockedEl.textContent = roadText.length > 18 ? roadText.substring(0, 16) + '...' : roadText;
      blockedEl.className = "metric-val text-red";
    } else {
      blockedEl.textContent = "None (All Clear)";
      blockedEl.className = "metric-val text-green";
    }
  }

  const heavyDelayEl = document.getElementById("metricHeavyDelay");
  if (heavyDelayEl) {
    const delayAlerts = MOCK_DATA.alerts.filter(a => a.severity === "High Delay" || a.severity === "Heavy Delay" || a.severity === "Caution");
    if (delayAlerts.length > 0) {
      const roadText = delayAlerts[0].road;
      heavyDelayEl.textContent = roadText.length > 18 ? roadText.substring(0, 16) + '...' : roadText;
      heavyDelayEl.className = "metric-val text-amber";
    } else {
      heavyDelayEl.textContent = "None (All Clear)";
      heavyDelayEl.className = "metric-val text-green";
    }
  }
}

function renderFleetList() {
  const fleetListEl = document.getElementById("fleetList");
  if (!fleetListEl) return;
  fleetListEl.innerHTML = "";

  MOCK_DATA.vehicles.forEach(v => {
    const card = document.createElement("div");
    card.className = "fleet-card";
    card.innerHTML = `
      <div class="truck-meta">
        <div class="truck-icon-badge"><i class="fa-solid fa-truck"></i></div>
        <div class="truck-info">
          <span class="truck-id">${v.id} - ${v.driver}</span>
          <span class="truck-sub">${v.cargo} | ${v.speed}</span>
        </div>
      </div>
      <span class="badge ${v.status === 'On Time' ? 'badge-green' : v.status === 'Diverted' ? 'badge-teal' : 'badge-red'}">${v.status}</span>
    `;

    card.addEventListener("click", () => {
      state.map.flyTo([v.lat, v.lng], 11, { duration: 1.2 });
      if (state.layers.vehicleMarkers[v.id]) {
        state.layers.vehicleMarkers[v.id].openPopup();
      }
    });

    fleetListEl.appendChild(card);
  });
}

function renderAlertsFeed() {
  const feedEl = document.getElementById("alertsFeed");
  if (!feedEl) return;
  feedEl.innerHTML = "";

  MOCK_DATA.alerts.forEach(alert => {
    let sevClass = "severity-blocked";
    let badgeClass = "badge-red";
    let displaySeverity = alert.severity;

    if (alert.severity === "High Delay") {
      sevClass = "severity-high-delay";
      badgeClass = "badge-amber";
    } else if (alert.severity === "Minor Risk" || alert.severity === "Caution") {
      sevClass = "severity-minor-risk";
      badgeClass = "badge-green";
      displaySeverity = "Minor Risk";
    } else if (alert.severity === "Clear") {
      sevClass = "severity-clear";
      badgeClass = "badge-green";
    }

    const item = document.createElement("div");
    item.className = `alert-item ${sevClass}`;
    item.innerHTML = `
      <div class="alert-header-row">
        <span class="alert-road">${alert.road}</span>
        <div class="alert-badge-group">
          <span class="badge ${badgeClass}">${displaySeverity.toUpperCase()}</span>
          <button class="btn-clear-alert" title="Clear this incident">
            <i class="fa-solid fa-circle-check"></i> Clear
          </button>
        </div>
      </div>
      <div class="alert-desc">${alert.desc}</div>
      <div class="alert-time"><i class="fa-regular fa-clock"></i> ${alert.timestamp}</div>
    `;

    const clearBtn = item.querySelector(".btn-clear-alert");
    if (clearBtn) {
      clearBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        removeIncident(alert.id);
      });
    }

    feedEl.appendChild(item);
  });

  if (document.getElementById("metricAlertCount")) {
    document.getElementById("metricAlertCount").textContent = `${MOCK_DATA.alerts.length} Alerts`;
  }
}

function removeIncident(alertId) {
  let removedRoad = "Incident";
  const index = MOCK_DATA.alerts.findIndex(a => a.id === alertId);

  if (index !== -1) {
    removedRoad = MOCK_DATA.alerts[index].road;
    MOCK_DATA.alerts.splice(index, 1);
  }

  // Remove corresponding hazard map marker from state.map and state.layers.hazardMarkers
  if (state.layers.hazardMarkers && state.layers.hazardMarkers.length > 0) {
    const markerIndex = state.layers.hazardMarkers.findIndex(m => {
      if (m.alertId === alertId) return true;
      const popup = m.getPopup();
      if (popup && popup.getContent()) {
        const content = popup.getContent();
        return content.includes(`removeIncident('${alertId}')`) || (removedRoad !== "Incident" && content.includes(removedRoad));
      }
      return false;
    });

    if (markerIndex !== -1) {
      state.map.removeLayer(state.layers.hazardMarkers[markerIndex]);
      state.layers.hazardMarkers.splice(markerIndex, 1);
    }
  }

  // Re-render Alerts Feed on the side text panel
  renderAlertsFeed();

  // Update metrics & Blocked Highways side text display
  updateDashboardMetrics();

  showToast(`Incident cleared: ${removedRoad}`, "success");
}

function removeIncidentByRoad(roadName) {
  const alertIndex = MOCK_DATA.alerts.findIndex(a => a.road === roadName || a.road.includes(roadName) || roadName.includes(a.road));
  if (alertIndex !== -1) {
    removeIncident(MOCK_DATA.alerts[alertIndex].id);
  } else {
    const markerIndex = state.layers.hazardMarkers.findIndex(m => {
      const popup = m.getPopup();
      return popup && popup.getContent() && popup.getContent().includes(roadName);
    });
    if (markerIndex !== -1) {
      state.map.removeLayer(state.layers.hazardMarkers[markerIndex]);
      state.layers.hazardMarkers.splice(markerIndex, 1);
    }
    renderAlertsFeed();
    updateDashboardMetrics();
    showToast(`Hazard cleared: ${roadName}`, "success");
  }
}

// ==========================================================================
// 11. Field Incident Reporter Modal Logic
// ==========================================================================
function openReportModal() {
  document.getElementById("reportModal").classList.add("active");
}

function closeReportModal() {
  document.getElementById("reportModal").classList.remove("active");
}

function findMinDistanceToRoute(lat, lng, route) {
  let minDistance = Infinity;
  for (let i = 0; i < route.length; i++) {
    const d = Math.hypot(lat - route[i][0], lng - route[i][1]);
    if (d < minDistance) minDistance = d;
  }
  return minDistance;
}

function handleIncidentFormSubmit(e) {
  e.preventDefault();

  const type = document.getElementById("incType").value;
  const severity = document.getElementById("incSeverity").value;
  const landmark = document.getElementById("incLandmark").value;
  const lat = parseFloat(document.getElementById("incLat").value);
  const lng = parseFloat(document.getElementById("incLng").value);
  const desc = document.getElementById("incDescription").value;

  if (isNaN(lat) || isNaN(lng)) {
    showToast("Please enter valid Latitude & Longitude coordinates", "danger");
    return;
  }

  const alertId = `ALT-${Date.now()}`;
  const isGreen = severity === "Minor Risk" || severity === "Clear";
  const isYellow = severity === "High Delay" || severity === "Caution";
  const pinClass = isGreen ? "pin-green" : isYellow ? "pin-amber" : "pin-hazard";
  const pinIcon = isGreen ? "fa-circle-exclamation" : isYellow ? "fa-cloud-showers-water" : "fa-triangle-exclamation";

  const hazardPin = createPinIcon(pinClass, pinIcon);
  const newMarker = L.marker([lat, lng], { icon: hazardPin })
    .addTo(state.map)
    .bindPopup(createHazardPopup({
      id: alertId,
      title: `${type} Hazard`,
      severity: severity,
      cause: desc || 'Reported by field dispatch operator.',
      statusText: landmark
    }));

  newMarker.alertId = alertId;
  state.layers.hazardMarkers.push(newMarker);
  state.map.flyTo([lat, lng], 11);
  newMarker.openPopup();

  const newAlert = {
    id: alertId,
    timestamp: "Just Now",
    road: landmark,
    severity: severity,
    desc: `${type}: ${desc || 'Reported by field dispatch operator.'}`
  };

  MOCK_DATA.alerts.unshift(newAlert);
  renderAlertsFeed();

  document.getElementById("incidentForm").reset();
  resetImageUpload();
  closeReportModal();

  showToast(`Incident Alert Broadcasted for ${landmark}`, "danger");

  // Dynamic Route Avoidance & Automated Rerouting Engine
  if (severity === "Blocked" || severity === "High Delay") {
    const minDistPrimary = findMinDistanceToRoute(lat, lng, MOCK_DATA.primaryRoute);
    const minDistAlt = findMinDistanceToRoute(lat, lng, MOCK_DATA.alternateRoute);

    if (state.activeRouteMode === "primary" && minDistPrimary < 0.08) {
      setTimeout(() => {
        applyAlternateRoute();
        const rainfallInput = document.getElementById("mlRainfall");
        if (rainfallInput) {
          rainfallInput.value = Math.max(220, parseInt(rainfallInput.value, 10) + 50);
          const rainfallVal = document.getElementById("mlRainfallVal");
          if (rainfallVal) rainfallVal.textContent = `${rainfallInput.value} mm`;
          runMLPrediction();
        }
        showToast(`🚨 Blockage reported on Primary NH-6! Fleet automatically diverted to NH-27 Bypass.`, "danger");
      }, 1000);
    } else if (state.activeRouteMode === "alternate" && minDistAlt < 0.08) {
      setTimeout(() => {
        resetPrimaryRoute();
        showToast(`🚨 Blockage reported on NH-27 Bypass! Fleet automatically rerouted via Primary NH-6 Corridor.`, "danger");
      }, 1000);
    } else if (minDistPrimary < 0.08) {
      showToast(`Incident logged on Primary NH-6. Fleet is safe on NH-27 Alternate Bypass.`, "success");
    } else if (minDistAlt < 0.08) {
      showToast(`Incident logged on NH-27 Bypass. Fleet is operating on Primary NH-6 Corridor.`, "info");
    }
  }
}

function setupFileUpload() {
  const incImageInput = document.getElementById("incImage");
  const uploadPlaceholder = document.getElementById("uploadPlaceholder");
  const uploadPreview = document.getElementById("uploadPreview");
  const previewImg = document.getElementById("previewImg");
  const removeImgBtn = document.getElementById("removeImgBtn");

  if (!incImageInput) return;

  incImageInput.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (evt) => {
        previewImg.src = evt.target.result;
        uploadPlaceholder.classList.add("hidden");
        uploadPreview.classList.remove("hidden");
      };
      reader.readAsDataURL(file);
    }
  });

  removeImgBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    resetImageUpload();
  });
}

function resetImageUpload() {
  document.getElementById("incImage").value = "";
  document.getElementById("previewImg").src = "";
  document.getElementById("uploadPlaceholder").classList.remove("hidden");
  document.getElementById("uploadPreview").classList.add("hidden");
}

// ==========================================================================
// 12. UI Event Listeners & Unified Workspace Tab Navigation
// ==========================================================================
function addSafeEventListener(elementId, eventName, handler) {
  const el = typeof elementId === "string" ? document.getElementById(elementId) : elementId;
  if (el) {
    el.addEventListener(eventName, handler);
  }
}

// ==========================================================================
// 12. UI Event Listeners & Unified Workspace Tab Navigation
// ==========================================================================
function initUIEventListeners() {
  // Tab Navigation Handler
  const tabBtns = document.querySelectorAll(".tab-btn");
  tabBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      tabBtns.forEach(b => b.classList.remove("active"));
      document.querySelectorAll(".tab-content").forEach(tc => tc.classList.remove("active"));

      btn.classList.add("active");
      const targetTab = btn.getAttribute("data-tab");
      const targetEl = document.getElementById(targetTab);
      if (targetEl) {
        targetEl.classList.add("active");
      }

      renderFleetList();
      renderCargoSelectOptions();
      renderAlertsFeed();
      updateDashboardMetrics();

      if (state.map) {
        setTimeout(() => state.map.invalidateSize(), 150);
      }
    });
  });

  // Full Map Toggles
  addSafeEventListener("fullMapToggleBtn", "click", toggleFullMap);
  addSafeEventListener("mapFullToggleQuickBtn", "click", toggleFullMap);

  // Brand Logo click restores dashboard view
  addSafeEventListener("brandLogo", "click", () => {
    if (state.isFullMap) toggleFullMap();
  });

  // Simulation Toggle
  addSafeEventListener("simToggleBtn", "click", toggleSimulation);

  // ML Slider Realtime Value Display & Calculation
  const rainfallInput = document.getElementById("mlRainfall");
  const rainfallVal = document.getElementById("mlRainfallVal");

  if (rainfallInput) {
    rainfallInput.addEventListener("input", (e) => {
      if (rainfallVal) rainfallVal.textContent = `${e.target.value} mm`;
      runMLPrediction();
    });
  }

  addSafeEventListener("mlRouteSelect", "change", runMLPrediction);
  addSafeEventListener("mlTerrain", "change", runMLPrediction);
  addSafeEventListener("calcRiskBtn", "click", runMLPrediction);

  // Route Switcher Buttons
  addSafeEventListener("applyAltRouteBtn", "click", applyAlternateRoute);
  addSafeEventListener("resetRouteBtn", "click", resetPrimaryRoute);

  // Individual Cargo Route Assignment Buttons
  addSafeEventListener("assignCargoAltBtn", "click", () => assignSelectedCargoRoute("alternate"));
  addSafeEventListener("assignCargoPrimaryBtn", "click", () => assignSelectedCargoRoute("primary"));
  // User Input Dispatch Form
  addSafeEventListener("userDispatchForm", "submit", handleUserDispatchSubmit);

  // Recenter Map Button
  addSafeEventListener("recenterMapBtn", "click", () => {
    if (state.map) state.map.flyTo([25.60, 92.20], 8, { duration: 1.0 });
  });

  // Incident Modal Handlers
  addSafeEventListener("openReportModalBtn", "click", openReportModal);
  addSafeEventListener("openReportModalBtn2", "click", openReportModal);
  addSafeEventListener("closeReportModalBtn", "click", closeReportModal);
  addSafeEventListener("cancelReportBtn", "click", closeReportModal);
  addSafeEventListener("incidentForm", "submit", handleIncidentFormSubmit);

  // Pick Coordinates from Map
  addSafeEventListener("pickLocationBtn", "click", () => {
    closeReportModal();
    state.pickLocationMode = true;
    const mapEl = document.getElementById("map");
    if (mapEl) mapEl.style.cursor = "crosshair";
    showToast("Click anywhere on the map to pick coordinates...", "info");
  });

  // File Upload Setup
  setupFileUpload();
}

// Toast Notification System
function showToast(message, type = "info") {
  const container = document.getElementById("toastContainer");
  const toast = document.createElement("div");
  
  let toastClass = "toast-info";
  let icon = "fa-circle-info";

  if (type === "danger") {
    toastClass = "toast-danger";
    icon = "fa-triangle-exclamation";
  } else if (type === "success") {
    toastClass = "toast-success";
    icon = "fa-circle-check";
  }

  toast.className = `toast ${toastClass}`;
  toast.innerHTML = `<i class="fa-solid ${icon}"></i> <span>${message}</span>`;

  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateX(-100%)";
    toast.style.transition = "all 0.3s ease";
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}
