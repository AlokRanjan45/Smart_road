/**
 * RoutePulse | Smart Logistics, NH Route Predictor & 6-Factor ML Risk Engine
 */

const DEV_STATIC_PORTS = new Set(["5500", "5501", "3000", "5173", "8080"]);
const API_BASE_URL =
  window.location.protocol === "file:" || DEV_STATIC_PORTS.has(window.location.port)
    ? "http://127.0.0.1:8000"
    : window.location.origin;

const ML_PRESETS = {
  nh6: {
    name: "NH-6 Sonapur Pass",
    rainfall: 165,
    temperature: 19,
    elevation: 1320,
    slope: 34,
    traffic: "HIGH",
    condition: "LANDSLIDE",
    landslide_prob: 88,
  },
  nh27: {
    name: "NH-27 Haflong Bypass",
    rainfall: 35,
    temperature: 27,
    elevation: 480,
    slope: 9,
    traffic: "LOW",
    condition: "NORMAL",
    landslide_prob: 12,
  },
  nh10: {
    name: "NH-10 Teesta Gorge",
    rainfall: 145,
    temperature: 17,
    elevation: 1150,
    slope: 32,
    traffic: "HIGH",
    condition: "WATERLOGGED",
    landslide_prob: 72,
  },
  nh44k: {
    name: "NH-44 Banihal Alpine Pass",
    rainfall: 95,
    temperature: 1,
    elevation: 2150,
    slope: 37,
    traffic: "HIGH",
    condition: "LANDSLIDE",
    landslide_prob: 82,
  },
  nh48: {
    name: "NH-48 Golden Quadrilateral",
    rainfall: 20,
    temperature: 36,
    elevation: 180,
    slope: 3,
    traffic: "MEDIUM",
    condition: "NORMAL",
    landslide_prob: 5,
  },
};

const MOCK_DATA = {
  hubs: {
    origin: {
      lat: 26.1445,
      lng: 91.7362,
      name: "Guwahati Logistics Hub (Depot-01)",
      city: "Guwahati",
      type: "Origin Hub",
    },
    destination: {
      lat: 24.8333,
      lng: 92.7789,
      name: "Silchar Cargo Terminal (Barak Valley)",
      city: "Silchar",
      type: "Destination Hub",
    },
  },
  primaryRoute:
    typeof REAL_ROUTE_GEOMETRY !== "undefined"
      ? REAL_ROUTE_GEOMETRY.primary
      : [
          [26.1445, 91.7362],
          [25.5788, 91.8933],
          [25.45, 92.2],
          [25.18, 92.36],
          [24.8333, 92.7789],
        ],
  alternateRoute:
    typeof REAL_ROUTE_GEOMETRY !== "undefined"
      ? REAL_ROUTE_GEOMETRY.alternate
      : [
          [26.1445, 91.7362],
          [26.34, 92.68],
          [25.88, 92.98],
          [25.17, 93.02],
          [24.8333, 92.7789],
        ],
  blockageZone: {
    id: "ALT-01",
    lat: 25.18,
    lng: 92.36,
    title: "Sonapur Tunnel Landslide (NH-6 Km 142)",
    severity: "Blocked",
    riskScore: 88,
    cause: "Torrential monsoon rain on steep 34° shale soil slopes",
    statusText: "NH-6 Impassable - Both Lanes Blocked",
  },
  vehicles: [
    {
      id: "TRK-201",
      driver: "Ramesh Sharma",
      age: 34,
      licensePlate: "AS-01-GC-4920",
      phone: "+91 98765 43210",
      cargo: "Medicine & Vaccine Supplies",
      speed: "38 km/h",
      routeType: "primary",
      currentStep: 250,
      status: "Delayed",
      lat: 25.45,
      lng: 92.2,
    },
    {
      id: "TRK-202",
      driver: "Biren Gogoi",
      age: 41,
      licensePlate: "AS-01-MK-8812",
      phone: "+91 98765 43211",
      cargo: "Perishable Relief Food",
      speed: "54 km/h",
      routeType: "primary",
      currentStep: 120,
      status: "On Time",
      lat: 25.9,
      lng: 91.88,
    },
    {
      id: "TRK-203",
      driver: "Subhash Roy",
      age: 38,
      licensePlate: "AS-01-TR-9004",
      phone: "+91 98765 43212",
      cargo: "Heavy Relief Machinery",
      speed: "46 km/h",
      routeType: "alternate",
      currentStep: 180,
      status: "Diverted",
      lat: 25.88,
      lng: 92.98,
    },
  ],
  alerts: [
    {
      id: "ALT-01",
      timestamp: "03:45 AM",
      road: "Sonapur Tunnel (NH-6 Km 142)",
      severity: "Blocked",
      desc: "Severe landslide & mudslide debris across 60m highway stretch. Complete road blockage.",
    },
    {
      id: "ALT-02",
      timestamp: "02:15 AM",
      road: "Jaintia Hills Sector (NH-6)",
      severity: "High Delay",
      desc: "Flash flood waterlogging near Jowai crossing. Single-lane emergency traffic only.",
    },
  ],
};

const state = {
  isInitialized: false,
  auth: {
    token: localStorage.getItem("routepulse_token") || null,
    user: null,
  },
  currentUser: {
    role: "company",
    driverId: null,
  },
  locations: [],
  currentRecommendedCoords: null,
  currentAlternateCoords: null,
  lastRouteResult: null,
  map: null,
  layers: {
    primaryPolyline: null,
    alternatePolyline: null,
    vehicleMarkers: {},
    roadMarkers: [],
    hazardMarkers: [],
    hubMarkers: [],
  },
  simulation: {
    isRunning: false,
    intervalId: null,
    speedMs: 1500,
  },
  activeRouteMode: "alternate",
  pickLocationMode: false,
  isFullMap: false,
};

// ==========================================================================
// 1. Initialization
// ==========================================================================
async function initApp() {
  if (state.isInitialized) {
    if (state.map) setTimeout(() => state.map.invalidateSize(), 100);
    return;
  }
  state.isInitialized = true;

  initUIEventListeners();
  populateLoginDriverSelect();
  renderFleetList();
  renderCargoSelectOptions();
  populateDispatchDriverSelect();
  renderAlertsFeed();
  updateDashboardMetrics();

  try {
    initMap();
    initMapLayers();
  } catch (err) {
    console.warn("Map initialization warning:", err);
  }

  // Load backend data concurrently
  await Promise.allSettled([
    restoreAuthSession(),
    loadLocations(),
    loadRealVehicles(),
    loadRealRoads(),
    loadRealAlerts(),
    loadRealDashboard(),
  ]);

  // Initial route prediction & 6-factor ML prediction
  await predictAndRenderRoute("Guwahati", "Silchar", "Safest", true);
  await runMLPrediction();

  setTimeout(() => {
    if (state.map) state.map.invalidateSize();
  }, 250);
}

document.addEventListener("DOMContentLoaded", initApp);

// ==========================================================================
// 2. Authentication System (Sign In / Sign Up / Session / Logout)
// ==========================================================================
function showAuthMessage(text, isError = true) {
  const box = document.getElementById("authMessageBox");
  if (!box) return;
  box.className = `auth-message ${isError ? "error" : "success"}`;
  box.innerHTML = `<i class="fa-solid ${isError ? "fa-circle-exclamation" : "fa-circle-check"}"></i> <span>${text}</span>`;
  box.classList.remove("hidden");
}

function clearAuthMessage() {
  const box = document.getElementById("authMessageBox");
  if (box) box.classList.add("hidden");
}

function switchAuthTab(mode) {
  clearAuthMessage();
  const tabSignin = document.getElementById("authTabSignin");
  const tabSignup = document.getElementById("authTabSignup");
  const formSignin = document.getElementById("authSigninForm");
  const formSignup = document.getElementById("authSignupForm");

  if (mode === "signup") {
    tabSignin?.classList.remove("active");
    tabSignup?.classList.add("active");
    formSignin?.classList.add("hidden");
    formSignup?.classList.remove("hidden");
  } else {
    tabSignup?.classList.remove("active");
    tabSignin?.classList.add("active");
    formSignup?.classList.add("hidden");
    formSignin?.classList.remove("hidden");
  }
}

function applyAuthenticatedSession(token, user, selectedDriverId = null) {
  state.auth.token = token;
  state.auth.user = user;
  localStorage.setItem("routepulse_token", token);
  localStorage.setItem("routepulse_user", JSON.stringify(user));

  const role = (user.role || "dispatcher").toLowerCase();
  if (role === "driver") {
    const vehicleId = selectedDriverId || user.vehicle_id || MOCK_DATA.vehicles[0]?.id || "TRK-201";
    enterDriverPortal(vehicleId, user.full_name);
  } else {
    enterCompanyPortal(user.full_name);
  }
}

async function restoreAuthSession() {
  const token = localStorage.getItem("routepulse_token");
  if (!token) return;
  try {
    const res = await fetch(`${API_BASE_URL}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      localStorage.removeItem("routepulse_token");
      localStorage.removeItem("routepulse_user");
      return;
    }
    const data = await res.json();
    if (data.user) {
      applyAuthenticatedSession(token, data.user);
    }
  } catch (err) {
    console.warn("Session restore skipped:", err);
  }
}

async function handleSignInSubmit(e) {
  e.preventDefault();
  clearAuthMessage();
  const identifier = document.getElementById("authSigninIdentifier")?.value.trim();
  const password = document.getElementById("authSigninPassword")?.value;
  if (!identifier || !password) {
    showAuthMessage("Please enter your email/username and password.");
    return;
  }

  const btn = document.getElementById("authSigninSubmitBtn");
  if (btn) btn.disabled = true;

  try {
    const res = await fetch(`${API_BASE_URL}/api/auth/signin`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email_or_username: identifier, password }),
    });
    const data = await res.json();
    if (!res.ok) {
      showAuthMessage(data.detail || "Sign-in failed. Check your credentials.");
      return;
    }
    showAuthMessage("Sign-in successful! Launching portal...", false);
    applyAuthenticatedSession(data.token, data.user);
    showToast(`Welcome back, ${data.user.full_name}!`, "success");
  } catch (err) {
    showAuthMessage("Unable to connect to authentication server. Ensure backend is running on port 8000.");
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function handleSignUpSubmit(e) {
  e.preventDefault();
  clearAuthMessage();

  const fullName = document.getElementById("authSignupName")?.value.trim();
  const username = document.getElementById("authSignupUsername")?.value.trim();
  const email = document.getElementById("authSignupEmail")?.value.trim();
  const password = document.getElementById("authSignupPassword")?.value;
  const role = document.getElementById("authSignupRole")?.value || "dispatcher";
  const vehicleId = role === "driver" ? document.getElementById("authSignupVehicleId")?.value : null;

  const btn = document.getElementById("authSignupSubmitBtn");
  if (btn) btn.disabled = true;

  try {
    const res = await fetch(`${API_BASE_URL}/api/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        full_name: fullName,
        username,
        email,
        password,
        role,
        vehicle_id: vehicleId,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showAuthMessage(data.detail || "Account creation failed.");
      return;
    }
    showAuthMessage("Account created! Entering portal...", false);
    applyAuthenticatedSession(data.token, data.user, vehicleId);
    showToast(`Account created for ${data.user.full_name}!`, "success");
  } catch (err) {
    showAuthMessage("Unable to reach authentication server. Ensure FastAPI is running on port 8000.");
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function quickDemoSignIn(role) {
  clearAuthMessage();
  const creds =
    role === "driver"
      ? { email_or_username: "driver@routepulse.com", password: "driver123" }
      : { email_or_username: "dispatcher@routepulse.com", password: "admin123" };

  try {
    const res = await fetch(`${API_BASE_URL}/api/auth/signin`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(creds),
    });
    const data = await res.json();
    if (!res.ok) {
      showAuthMessage(data.detail || "Demo sign-in failed.");
      return;
    }
    const selectedDriver =
      role === "driver" ? document.getElementById("landingDriverSelect")?.value : null;
    applyAuthenticatedSession(data.token, data.user, selectedDriver);
    showToast(`Signed in as ${data.user.full_name} (${data.user.role})`, "success");
  } catch (err) {
    showAuthMessage("Backend server not reachable at " + API_BASE_URL);
  }
}

async function logoutUser() {
  const token = state.auth.token;
  if (token) {
    try {
      await fetch(`${API_BASE_URL}/api/auth/signout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch (_) {}
  }
  state.auth.token = null;
  state.auth.user = null;
  localStorage.removeItem("routepulse_token");
  localStorage.removeItem("routepulse_user");
  openLoginLandingPage();
  showToast("Signed out of RoutePulse", "info");
}

function enterCompanyPortal(displayName = "Logistics Company") {
  state.currentUser = { role: "company", driverId: null };
  document.getElementById("telemetryContainer")?.classList.remove("hidden");
  document.getElementById("driverViewContainer")?.classList.add("hidden");

  const badge = document.getElementById("userProfileBadge");
  if (badge) {
    badge.innerHTML = `<i class="fa-solid fa-building-user text-teal"></i> <span>${displayName} (Dispatcher)</span>`;
  }
  closeLoginModal();
  closeLoginLandingPage();
  setTimeout(() => state.map?.invalidateSize(), 200);
}

function enterDriverPortal(driverId, displayName = null) {
  const v = MOCK_DATA.vehicles.find((item) => item.id === driverId) || MOCK_DATA.vehicles[0];
  if (!v) return;
  state.currentUser = { role: "driver", driverId: v.id };

  document.getElementById("telemetryContainer")?.classList.add("hidden");
  document.getElementById("driverViewContainer")?.classList.remove("hidden");

  const badge = document.getElementById("userProfileBadge");
  if (badge) {
    badge.innerHTML = `<i class="fa-solid fa-id-card text-amber"></i> <span>${displayName || v.driver} (${v.id})</span>`;
  }

  closeLoginModal();
  closeLoginLandingPage();
  renderDriverPortal(v.id);

  setTimeout(() => {
    if (state.map) {
      state.map.invalidateSize();
      state.map.flyTo([v.lat, v.lng], 11, { duration: 1.0 });
      state.layers.vehicleMarkers[v.id]?.openPopup();
    }
  }, 300);
}

function openLoginLandingPage() {
  populateLoginDriverSelect();
  clearAuthMessage();
  document.getElementById("portalLoginLandingPage")?.classList.remove("hidden");
}

function closeLoginLandingPage() {
  document.getElementById("portalLoginLandingPage")?.classList.add("hidden");
}

function openLoginModal() {
  populateLoginDriverSelect();
  document.getElementById("loginModal")?.classList.add("active");
}

function closeLoginModal() {
  document.getElementById("loginModal")?.classList.remove("active");
}

// ==========================================================================
// 3. Location Catalog & Source/Destination NH Route Prediction
// ==========================================================================
async function loadLocations() {
  try {
    const res = await fetch(`${API_BASE_URL}/api/routes/locations`);
    if (!res.ok) return;
    const data = await res.json();
    if (!Array.isArray(data.locations) || data.locations.length === 0) return;

    state.locations = data.locations;
    populateLocationDropdown("inputSource", "Guwahati");
    populateLocationDropdown("inputDestination", "Silchar");
    populateLocationDropdown("optSource", "Guwahati");
    populateLocationDropdown("optDestination", "Silchar");
  } catch (err) {
    console.warn("Could not load locations catalog:", err);
  }
}

function populateLocationDropdown(selectId, defaultCity) {
  const selectEl = document.getElementById(selectId);
  if (!selectEl || state.locations.length === 0) return;

  selectEl.innerHTML = "";
  const groups = {};
  state.locations.forEach((loc) => {
    const grp = loc.region && loc.region.includes("Northeast") ? "Northeast India Hubs & Cities" : "Pan-India Major Hubs & Passes";
    if (!groups[grp]) groups[grp] = [];
    groups[grp].push(loc);
  });

  Object.entries(groups).forEach(([groupLabel, locs]) => {
    const optgroup = document.createElement("optgroup");
    optgroup.label = groupLabel;
    locs.forEach((loc) => {
      const opt = document.createElement("option");
      opt.value = loc.city;
      opt.textContent = `${loc.city} (${loc.state})`;
      if (loc.city.toLowerCase() === defaultCity.toLowerCase()) opt.selected = true;
      optgroup.appendChild(opt);
    });
    selectEl.appendChild(optgroup);
  });

  const customOpt = document.createElement("option");
  customOpt.value = "__CUSTOM__";
  customOpt.textContent = "Other (Type Custom Indian City)...";
  selectEl.appendChild(customOpt);
}

function readLocationValue(selectId, customInputId) {
  const sel = document.getElementById(selectId);
  const custom = document.getElementById(customInputId);
  if (!sel) return "";
  if (sel.value === "__CUSTOM__") {
    return custom ? custom.value.trim() : "";
  }
  return sel.value;
}

function toggleCustomCityInput(selectId, customInputId) {
  const sel = document.getElementById(selectId);
  const custom = document.getElementById(customInputId);
  if (!sel || !custom) return;
  if (sel.value === "__CUSTOM__") {
    custom.classList.remove("hidden");
    custom.focus();
  } else {
    custom.classList.add("hidden");
  }
}

function syncRouteSelectors(fromPrefix, toPrefix) {
  const srcSel = document.getElementById(`${fromPrefix}Source`);
  const dstSel = document.getElementById(`${fromPrefix}Destination`);
  const prefSel = document.getElementById(fromPrefix === "input" ? "inputPreference" : "optPreference");

  const tSrc = document.getElementById(`${toPrefix}Source`);
  const tDst = document.getElementById(`${toPrefix}Destination`);
  const tPref = document.getElementById(toPrefix === "input" ? "inputPreference" : "optPreference");

  if (srcSel && tSrc && tSrc.value !== srcSel.value) tSrc.value = srcSel.value;
  if (dstSel && tDst && tDst.value !== dstSel.value) tDst.value = dstSel.value;
  if (prefSel && tPref && tPref.value !== prefSel.value) tPref.value = prefSel.value;

  toggleCustomCityInput(`${toPrefix}Source`, `${toPrefix}SourceCustom`);
  toggleCustomCityInput(`${toPrefix}Destination`, `${toPrefix}DestinationCustom`);
}

function swapLocations(sourceId, destId, sourceCustomId, destCustomId) {
  const srcEl = document.getElementById(sourceId);
  const dstEl = document.getElementById(destId);
  if (!srcEl || !dstEl) return;

  const tmp = srcEl.value;
  srcEl.value = dstEl.value;
  dstEl.value = tmp;

  const cSrc = document.getElementById(sourceCustomId);
  const cDst = document.getElementById(destCustomId);
  if (cSrc && cDst) {
    const tmpC = cSrc.value;
    cSrc.value = cDst.value;
    cDst.value = tmpC;
  }

  toggleCustomCityInput(sourceId, sourceCustomId);
  toggleCustomCityInput(destId, destCustomId);
}

function getBadgeClassForRisk(level) {
  const lv = (level || "LOW").toUpperCase();
  if (lv === "CRITICAL" || lv === "HIGH") return "badge-red";
  if (lv === "MEDIUM") return "badge-amber";
  return "badge-green";
}

function getTextClassForRisk(level) {
  const lv = (level || "LOW").toUpperCase();
  if (lv === "CRITICAL" || lv === "HIGH") return "text-red";
  if (lv === "MEDIUM") return "text-amber";
  return "text-green";
}

async function predictAndRenderRoute(source, destination, preference = "Safest", silent = false) {
  if (!source || !destination) {
    if (!silent) showToast("Please choose both Source and Destination.", "danger");
    return null;
  }

  try {
    const res = await fetch(`${API_BASE_URL}/api/routes/recommend`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ source, destination, preference }),
    });
    const data = await res.json();
    if (!res.ok) {
      if (!silent) showToast(data.detail || "Route recommendation failed", "danger");
      return null;
    }

    state.lastRouteResult = data;
    renderRoutePredictionUI(data);
    updateMapForRecommendedCorridor(data);
    return data;
  } catch (err) {
    console.error("Route recommendation error:", err);
    if (!silent) showToast("Unable to connect to route recommendation API.", "danger");
    return null;
  }
}

function renderRoutePredictionUI(data) {
  const rec = data.recommended_road;
  const alt = (data.alternate_routes && data.alternate_routes[0]) || null;
  const srcCity = data.source?.city || "Origin";
  const dstCity = data.destination?.city || "Destination";

  // Header status pill
  const headerStatus = document.getElementById("headerStatusText");
  if (headerStatus) {
    headerStatus.textContent = `${srcCity} – ${dstCity} (${rec.nh_number})`;
  }

  // Tab 1 Dispatch NH Banner
  const pill = document.getElementById("dispatchNhPill");
  const name = document.getElementById("dispatchNhName");
  const badge = document.getElementById("dispatchNhRiskBadge");
  const path = document.getElementById("dispatchNhPath");
  const dist = document.getElementById("dispatchNhDist");
  const time = document.getElementById("dispatchNhTime");
  const reason = document.getElementById("dispatchNhReason");

  if (pill) pill.textContent = rec.nh_number;
  if (name) name.textContent = rec.road_name;
  if (badge) {
    badge.className = `badge ${getBadgeClassForRisk(rec.risk_level)}`;
    badge.textContent = `${rec.risk_level} RISK (${rec.risk_score}%)`;
  }
  if (path) path.textContent = rec.highway_corridor;
  if (dist) dist.textContent = `${rec.distance_km} km`;
  if (time) time.textContent = rec.estimated_time;
  if (reason) reason.textContent = rec.reason;

  // Tab 2 Metrics
  const mActive = document.getElementById("metricActiveRoute");
  const mEta = document.getElementById("metricOptEta");
  const mDist = document.getElementById("metricOptDist");
  const mRisk = document.getElementById("metricOptRiskLevel");
  if (mActive) mActive.textContent = `${rec.nh_number} (${srcCity}-${dstCity})`;
  if (mEta) mEta.textContent = rec.estimated_time;
  if (mDist) mDist.textContent = `${rec.distance_km} km`;
  if (mRisk) {
    mRisk.textContent = `${rec.risk_level} (${rec.risk_score}%)`;
    mRisk.className = `metric-val ${getTextClassForRisk(rec.risk_level)}`;
  }

  // Tab 2 Recommended Card
  document.getElementById("optRecTitle").textContent = `Recommended: ${rec.nh_number}`;
  const recBadge = document.getElementById("optRecBadge");
  recBadge.className = `badge ${getBadgeClassForRisk(rec.risk_level)} ml-auto`;
  recBadge.textContent = rec.blocked ? "BLOCKED" : `${rec.risk_level} RISK`;
  document.getElementById("optRecPath").textContent = rec.highway_corridor;
  document.getElementById("optRecDist").textContent = `${rec.distance_km} km`;
  document.getElementById("optRecTime").textContent = rec.estimated_time;
  const recRiskBadge = document.getElementById("optRecRisk");
  recRiskBadge.className = `badge ${getBadgeClassForRisk(rec.risk_level)}`;
  recRiskBadge.textContent = `${rec.risk_score}% ${rec.risk_level}`;
  document.getElementById("optRecTerrain").textContent = rec.terrain_type;

  // Tab 2 Alternate Card
  const altTitle = document.getElementById("optAltTitle");
  const altBadge = document.getElementById("optAltBadge");
  const altPath = document.getElementById("optAltPath");
  const altDist = document.getElementById("optAltDist");
  const altTime = document.getElementById("optAltTime");
  const altRisk = document.getElementById("optAltRisk");
  const altTerrain = document.getElementById("optAltTerrain");
  const altIcon = document.getElementById("optAltIcon");

  if (alt) {
    altTitle.textContent = `Alternate: ${alt.nh_number}`;
    altBadge.className = `badge ${getBadgeClassForRisk(alt.risk_level)} ml-auto`;
    altBadge.textContent = alt.blocked ? "CRITICAL / BLOCKED" : `${alt.risk_level} RISK`;
    altPath.textContent = alt.highway_corridor;
    altDist.textContent = `${alt.distance_km} km`;
    altTime.textContent = alt.estimated_time;
    altTime.className = `value ${getTextClassForRisk(alt.risk_level)}`;
    altRisk.className = `badge ${getBadgeClassForRisk(alt.risk_level)}`;
    altRisk.textContent = `${alt.risk_score}% ${alt.risk_level}`;
    altTerrain.textContent = alt.terrain_type;
    if (altIcon) {
      altIcon.className = `fa-solid ${alt.blocked || alt.risk_level === "CRITICAL" ? "fa-circle-exclamation text-red" : "fa-route text-amber"}`;
    }
  } else {
    altTitle.textContent = "No Secondary NH Alternate";
    altBadge.className = "badge badge-blue ml-auto";
    altBadge.textContent = "SINGLE CORRIDOR";
    altPath.textContent = `Direct ${rec.nh_number} is the sole National Highway connecting ${srcCity} and ${dstCity}.`;
    altDist.textContent = "—";
    altTime.textContent = "—";
    altRisk.className = "badge badge-blue";
    altRisk.textContent = "N/A";
    altTerrain.textContent = rec.terrain_type;
  }

  // Update map legend labels
  const legAlt = document.getElementById("legendAltLabel");
  const legPri = document.getElementById("legendPrimaryLabel");
  const legOrg = document.getElementById("legendOriginLabel");
  const legDst = document.getElementById("legendDestLabel");
  if (legAlt) legAlt.textContent = `${rec.nh_number} (Recommended)`;
  if (legPri) legPri.textContent = alt ? `${alt.nh_number} (Alternate)` : "Alternate NH";
  if (legOrg) legOrg.textContent = `${srcCity} (Source)`;
  if (legDst) legDst.textContent = `${dstCity} (Destination)`;
}

function updateMapForRecommendedCorridor(data) {
  if (!state.map) return;

  const rec = data.recommended_road;
  const alt = (data.alternate_routes && data.alternate_routes[0]) || null;
  const src = data.source;
  const dst = data.destination;

  const isGuwahatiSilchar =
    [src.city.toLowerCase(), dst.city.toLowerCase()].includes("guwahati") &&
    [src.city.toLowerCase(), dst.city.toLowerCase()].includes("silchar");

  let recCoords = rec.path_coordinates || [
    [src.latitude, src.longitude],
    [dst.latitude, dst.longitude],
  ];
  let altCoords = alt?.path_coordinates || [];

  if (isGuwahatiSilchar && typeof REAL_ROUTE_GEOMETRY !== "undefined") {
    if (rec.nh_number.includes("27")) {
      recCoords = REAL_ROUTE_GEOMETRY.alternate;
      altCoords = REAL_ROUTE_GEOMETRY.primary;
    } else {
      recCoords = REAL_ROUTE_GEOMETRY.primary;
      altCoords = REAL_ROUTE_GEOMETRY.alternate;
    }
  }

  state.currentRecommendedCoords = recCoords;
  state.currentAlternateCoords = altCoords.length ? altCoords : recCoords;
  MOCK_DATA.alternateRoute = recCoords;
  MOCK_DATA.primaryRoute = altCoords.length ? altCoords : recCoords;

  if (state.layers.alternatePolyline) {
    state.layers.alternatePolyline.setLatLngs(recCoords);
    state.layers.alternatePolyline.setStyle({
      color: rec.risk_level === "CRITICAL" ? "#ef4444" : "#10b981",
      weight: 6,
      opacity: 0.95,
    });
    state.layers.alternatePolyline.setTooltipContent(
      `Recommended ${rec.nh_number}: ${rec.highway_corridor} (${rec.risk_level} ${rec.risk_score}%)`
    );
  }

  if (state.layers.primaryPolyline) {
    if (altCoords.length > 0) {
      state.layers.primaryPolyline.setLatLngs(altCoords);
      state.layers.primaryPolyline.setStyle({
        color: alt?.blocked || alt?.risk_level === "CRITICAL" ? "#ef4444" : "#f59e0b",
        weight: 4,
        opacity: 0.75,
        dashArray: "10, 8",
      });
      state.layers.primaryPolyline.setTooltipContent(
        `Alternate ${alt?.nh_number || "Corridor"}: ${alt?.risk_level || ""} (${alt?.risk_score || 0}%)`
      );
    } else {
      state.layers.primaryPolyline.setLatLngs([]);
    }
  }

  // Update Origin & Destination Hub markers
  state.layers.hubMarkers.forEach((m) => state.map.removeLayer(m));
  state.layers.hubMarkers = [];

  const originPin = createPinIcon("pin-hub", "fa-warehouse");
  const destPin = createPinIcon("pin-dest", "fa-truck-loading");

  const originMarker = L.marker([src.latitude, src.longitude], { icon: originPin })
    .addTo(state.map)
    .bindPopup(
      createHubPopup({
        name: src.name,
        city: `${src.city}, ${src.state || "India"}`,
        type: "Source Hub",
      })
    );

  const destMarker = L.marker([dst.latitude, dst.longitude], { icon: destPin })
    .addTo(state.map)
    .bindPopup(
      createHubPopup({
        name: dst.name,
        city: `${dst.city}, ${dst.state || "India"}`,
        type: "Destination Hub",
      })
    );

  state.layers.hubMarkers.push(originMarker, destMarker);

  const bounds = L.latLngBounds(recCoords.concat(altCoords));
  if (bounds.isValid()) {
    state.map.fitBounds(bounds, { padding: [45, 45], maxZoom: 11 });
  }
}

// ==========================================================================
// 4. 6-Factor ML Risk Predictor (Tab 3)
// ==========================================================================
function syncMLInputLabels() {
  const rain = document.getElementById("mlRainfall")?.value ?? "165";
  const temp = document.getElementById("mlTemperature")?.value ?? "19";
  const elev = document.getElementById("mlElevation")?.value ?? "1320";
  const slope = document.getElementById("mlSlope")?.value ?? "34";
  const lprob = document.getElementById("mlLandslideProb")?.value ?? "88";

  const setTxt = (id, txt) => {
    const el = document.getElementById(id);
    if (el) el.textContent = txt;
  };
  setTxt("mlRainfallVal", `${rain} mm`);
  setTxt("mlTemperatureVal", `${temp} °C`);
  setTxt("mlElevationVal", `${elev} m`);
  setTxt("mlSlopeVal", `${slope}°`);
  setTxt("mlLandslideProbVal", `${lprob}%`);

  setTxt("metricRainfallVal", `${rain} mm`);
  setTxt("metricTemperatureVal", `${temp} °C`);
  setTxt("metricTerrainSummaryVal", `${elev}m / ${slope}°`);
}

function applyMLPreset(presetKey) {
  const p = ML_PRESETS[presetKey];
  if (!p) return;

  document.querySelectorAll(".preset-chip").forEach((chip) => {
    chip.classList.toggle("active", chip.getAttribute("data-preset") === presetKey);
  });

  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val;
  };
  setVal("mlRainfall", p.rainfall);
  setVal("mlTemperature", p.temperature);
  setVal("mlElevation", p.elevation);
  setVal("mlSlope", p.slope);
  setVal("mlTrafficDensity", p.traffic);
  setVal("mlRoadCondition", p.condition);
  setVal("mlLandslideProb", p.landslide_prob);

  syncMLInputLabels();
  runMLPrediction();
}

function syncLandslideFromCondition() {
  const cond = document.getElementById("mlRoadCondition")?.value;
  const slider = document.getElementById("mlLandslideProb");
  if (!cond || !slider) return;
  const map = { NORMAL: 10, DAMAGED: 42, WATERLOGGED: 68, LANDSLIDE: 90 };
  if (map[cond] !== undefined) {
    slider.value = map[cond];
    syncMLInputLabels();
  }
}

async function fetchLiveWeatherIntoML() {
  try {
    const res = await fetch(
      `${API_BASE_URL}/api/prediction/weather-risk?latitude=25.5788&longitude=91.8933`
    );
    if (!res.ok) throw new Error("Weather fetch failed");
    const data = await res.json();
    if (data.weather) {
      const rainEl = document.getElementById("mlRainfall");
      const tempEl = document.getElementById("mlTemperature");
      if (rainEl) rainEl.value = Math.min(300, Math.round(data.weather.rain ?? 20));
      if (tempEl) tempEl.value = Math.round(data.weather.temperature ?? 24);
      syncMLInputLabels();
      await runMLPrediction();
      showToast(
        `Live weather loaded: ${Math.round(data.weather.rain ?? 0)}mm rain, ${Math.round(data.weather.temperature ?? 24)}°C`,
        "success"
      );
    }
  } catch (err) {
    showToast("Live weather unavailable; adjust sliders manually.", "info");
  }
}

async function runMLPrediction() {
  syncMLInputLabels();

  const payload = {
    rainfall: parseFloat(document.getElementById("mlRainfall")?.value || "165"),
    temperature: parseFloat(document.getElementById("mlTemperature")?.value || "19"),
    traffic_level: document.getElementById("mlTrafficDensity")?.value || "HIGH",
    elevation: parseFloat(document.getElementById("mlElevation")?.value || "1320"),
    slope: parseFloat(document.getElementById("mlSlope")?.value || "34"),
    condition: document.getElementById("mlRoadCondition")?.value || "LANDSLIDE",
    landslide_prob: parseFloat(document.getElementById("mlLandslideProb")?.value || "88"),
  };

  try {
    const res = await fetch(`${API_BASE_URL}/api/prediction/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error("Prediction API failed");
    const data = await res.json();
    renderMLResultUI(data);
  } catch (err) {
    console.error("ML prediction API error:", err);
  }
}

function renderMLResultUI(data) {
  const score = Number(data.risk_score ?? 0);
  const level = (data.risk_level || "LOW").toUpperCase();

  const scoreVal = document.getElementById("mlScoreVal");
  const gaugeFill = document.getElementById("mlGaugeFill");
  const badge = document.getElementById("mlRiskBadge");
  const card = document.getElementById("mlResultCard");
  const exp = document.getElementById("mlExplanationText");
  const rec = document.getElementById("mlRecText");
  const metricRisk = document.getElementById("metricRiskScore");

  if (scoreVal) scoreVal.textContent = `${score.toFixed(1)}%`;
  if (gaugeFill) gaugeFill.style.width = `${Math.min(100, Math.max(0, score))}%`;

  if (card) {
    card.classList.remove("risk-low", "risk-med", "risk-high");
    card.classList.add(
      level === "LOW" ? "risk-low" : level === "MEDIUM" ? "risk-med" : "risk-high"
    );
  }

  if (badge) {
    badge.className = `badge ${getBadgeClassForRisk(level)}`;
    badge.textContent = `${level} RISK`;
  }

  if (metricRisk) {
    metricRisk.textContent = `${Math.round(score)}% ${level}`;
    metricRisk.className = `metric-val ${getTextClassForRisk(level)}`;
  }

  if (exp && data.explanation) exp.textContent = data.explanation;
  if (rec && data.safety_recommendation) rec.textContent = data.safety_recommendation;

  const fb = data.factors_breakdown || {};
  const setBar = (pctId, fillId, pctVal) => {
    const p = Math.max(0, Math.min(100, Number(pctVal || 0)));
    const pEl = document.getElementById(pctId);
    const fEl = document.getElementById(fillId);
    if (pEl) pEl.textContent = `${p}%`;
    if (fEl) fEl.style.width = `${p}%`;
  };

  setBar("factorRainfallPct", "factorRainfallFill", fb.rainfall_pct);
  setBar("factorTempPct", "factorTempFill", fb.temperature_pct);
  setBar("factorTrafficPct", "factorTrafficFill", fb.traffic_pct);
  setBar("factorElevPct", "factorElevFill", fb.elevation_pct);
  setBar("factorSlopePct", "factorSlopeFill", fb.slope_pct);
  setBar("factorLandslidePct", "factorLandslideFill", fb.landslide_condition_pct);
}

// ==========================================================================
// 5. Backend Fleet, Roads & Alerts Sync
// ==========================================================================
async function loadRealVehicles() {
  try {
    const res = await fetch(`${API_BASE_URL}/api/vehicles/`);
    if (!res.ok) return;
    const data = await res.json();
    if (Array.isArray(data.vehicles) && data.vehicles.length > 0) {
      MOCK_DATA.vehicles = data.vehicles.map((v) => ({
        id: v.vehicle_id,
        driver: v.driver_name,
        age: v.age || 35,
        licensePlate: v.license_plate || "AS-01-GC-4920",
        phone: v.phone || "+91 98765 43210",
        cargo: v.cargo,
        speed: `${v.speed || 45} km/h`,
        routeType: v.route_type || (v.status === "DIVERTED" ? "alternate" : "primary"),
        currentStep: 0,
        status: v.status === "DIVERTED" ? "Diverted" : v.status === "DELAYED" ? "Delayed" : "On Time",
        lat: v.latitude,
        lng: v.longitude,
      }));
      renderVehicleMarkers();
      renderFleetList();
      renderCargoSelectOptions();
      populateLoginDriverSelect();
      populateDispatchDriverSelect();
      updateDashboardMetrics();
    }
  } catch (err) {
    console.warn("Vehicle API connection fallback:", err);
  }
}

async function loadRealRoads() {
  try {
    const res = await fetch(`${API_BASE_URL}/api/roads/`);
    if (!res.ok) return;
    const data = await res.json();
    if (!state.map || !data.roads) return;

    state.layers.roadMarkers.forEach((m) => state.map.removeLayer(m));
    state.layers.roadMarkers = [];

    data.roads.forEach((road) => {
      const riskScore = Number(road.risk_score || 0);
      const markerColor =
        road.blocked || riskScore >= 70 ? "#ef4444" : riskScore >= 40 ? "#f59e0b" : "#10b981";
      const marker = L.circleMarker([road.latitude, road.longitude], {
        radius: 7,
        color: markerColor,
        fillColor: markerColor,
        fillOpacity: 0.8,
        weight: 2,
      }).addTo(state.map);

      marker.bindPopup(`
        <div class="popup-card">
          <div class="popup-header">
            <span class="popup-title">${road.road_name}</span>
            <span class="badge ${getBadgeClassForRisk(road.ai_risk_level)}">${road.ai_risk_level || "LOW"}</span>
          </div>
          <div class="popup-row"><span>NH:</span> <span>${road.nh_number || road.road_id}</span></div>
          <div class="popup-row"><span>Elevation / Slope:</span> <span>${road.elevation_m || 150}m / ${road.slope_deg || 5}°</span></div>
          <div class="popup-row"><span>Temp / Rain:</span> <span>${road.temperature_c || 25}°C / ${road.rainfall || 0}mm</span></div>
          <div class="popup-row"><span>ML Risk Score:</span> <span>${riskScore}%</span></div>
          <div class="popup-row"><span>Status:</span> <span>${road.blocked ? "BLOCKED" : "OPEN"}</span></div>
        </div>
      `);
      state.layers.roadMarkers.push(marker);
    });
  } catch (err) {
    console.warn("Road API connection fallback:", err);
  }
}

async function loadRealAlerts() {
  try {
    const res = await fetch(`${API_BASE_URL}/api/alerts/`);
    if (!res.ok) return;
    const data = await res.json();
    if (Array.isArray(data.alerts) && data.alerts.length > 0) {
      MOCK_DATA.alerts = data.alerts.map((a, idx) => ({
        id: a.road_id || `ALT-${idx + 1}`,
        road: a.road_name,
        severity:
          a.blocked || a.risk_level === "CRITICAL" || a.risk_level === "HIGH"
            ? "Blocked"
            : a.risk_level === "MEDIUM"
            ? "High Delay"
            : "Clear",
        desc: a.message,
        timestamp: a.created_at ? new Date(a.created_at).toLocaleTimeString() : "Active",
      }));
      renderAlertsFeed();
      updateDashboardMetrics();
    }
  } catch (err) {
    console.warn("Alert API connection fallback:", err);
  }
}

async function loadRealDashboard() {
  try {
    const res = await fetch(`${API_BASE_URL}/api/dashboard/`);
    if (!res.ok) return;
    const data = await res.json();
    if (!data.summary) return;
    const summary = data.summary;
    const fleetEl = document.getElementById("metricFleetCount");
    if (fleetEl && summary.total_vehicles) {
      fleetEl.textContent = `${summary.total_vehicles} Trucks`;
    }
  } catch (_) {}
}

// ==========================================================================
// 6. Leaflet Map Setup & Markers
// ==========================================================================
function initMap() {
  if (state.map) {
    setTimeout(() => state.map.invalidateSize(), 100);
    return;
  }
  const mapEl = document.getElementById("map");
  if (!mapEl || typeof L === "undefined") return;

  state.map = L.map("map", {
    center: [25.6, 92.2],
    zoom: 7,
    zoomControl: false,
  });

  L.control.zoom({ position: "topleft" }).addTo(state.map);

  L.tileLayer("https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap contributors",
  }).addTo(state.map);

  state.map.on("click", (e) => {
    if (state.pickLocationMode) {
      const { lat, lng } = e.latlng;
      document.getElementById("incLat").value = lat.toFixed(4);
      document.getElementById("incLng").value = lng.toFixed(4);
      const lm = document.getElementById("incLandmark");
      if (lm && !lm.value) lm.value = `Pinned Location [${lat.toFixed(4)}, ${lng.toFixed(4)}]`;
      state.pickLocationMode = false;
      document.getElementById("map").style.cursor = "default";
      showToast("Coordinates picked from map!", "success");
      openReportModal();
    }
  });
}

function initMapLayers() {
  if (!state.map || state.layers.primaryPolyline) return;

  state.layers.primaryPolyline = L.polyline(MOCK_DATA.primaryRoute, {
    color: "#ef4444",
    weight: 4,
    opacity: 0.75,
    dashArray: "10, 8",
  })
    .addTo(state.map)
    .bindTooltip("Alternate / Disrupted NH Corridor", { sticky: true });

  state.layers.alternatePolyline = L.polyline(MOCK_DATA.alternateRoute, {
    color: "#10b981",
    weight: 6,
    opacity: 0.95,
  })
    .addTo(state.map)
    .bindTooltip("Recommended Safe NH Corridor", { sticky: true });

  const originPin = createPinIcon("pin-hub", "fa-warehouse");
  const destPin = createPinIcon("pin-dest", "fa-truck-loading");
  state.layers.hubMarkers.push(
    L.marker([MOCK_DATA.hubs.origin.lat, MOCK_DATA.hubs.origin.lng], { icon: originPin })
      .addTo(state.map)
      .bindPopup(createHubPopup(MOCK_DATA.hubs.origin)),
    L.marker([MOCK_DATA.hubs.destination.lat, MOCK_DATA.hubs.destination.lng], { icon: destPin })
      .addTo(state.map)
      .bindPopup(createHubPopup(MOCK_DATA.hubs.destination))
  );

  const hazardMarker = L.marker([MOCK_DATA.blockageZone.lat, MOCK_DATA.blockageZone.lng], {
    icon: createPinIcon("pin-hazard", "fa-triangle-exclamation"),
  })
    .addTo(state.map)
    .bindPopup(createHazardPopup(MOCK_DATA.blockageZone));
  hazardMarker.alertId = "ALT-01";
  state.layers.hazardMarkers.push(hazardMarker);

  renderVehicleMarkers();
}

function createPinIcon(cssClass, iconClass) {
  return L.divIcon({
    className: "custom-div-icon",
    html: `<div class="marker-pin ${cssClass}"><i class="fa-solid ${iconClass}"></i></div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 34],
    popupAnchor: [0, -30],
  });
}

function createVehicleIcon(status, vehicleId) {
  let statusClass = "";
  if (status === "Diverted") statusClass = "status-diverted";
  if (status === "Delayed") statusClass = "status-delayed";
  const tagLabel = vehicleId ? `<span class="vehicle-tag">${vehicleId}</span>` : "";
  return L.divIcon({
    className: "custom-div-icon",
    html: `<div class="vehicle-marker-box ${statusClass}"><i class="fa-solid fa-truck"></i>${tagLabel}</div>`,
    iconSize: [40, 40],
    iconAnchor: [20, 20],
    popupAnchor: [0, -22],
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
  const isGreen = hazard.severity === "Minor Risk" || hazard.severity === "Clear";
  const isYellow = hazard.severity === "High Delay";
  const badgeClass = isGreen ? "badge-green" : isYellow ? "badge-amber" : "badge-red";
  const titleClass = isGreen ? "text-green" : isYellow ? "text-amber" : "text-red";
  return `
    <div class="popup-card">
      <div class="popup-header">
        <span class="popup-title ${titleClass}">${hazard.title}</span>
        <span class="badge ${badgeClass}">${(hazard.severity || "BLOCKED").toUpperCase()}</span>
      </div>
      <div class="popup-row"><span>Cause:</span> <span>${hazard.cause}</span></div>
      <div class="popup-row"><span>Status:</span> <span class="${titleClass}">${hazard.statusText}</span></div>
      <button class="btn btn-success btn-sm btn-full mt-2" onclick="removeIncident('${alertId}')">
        <i class="fa-solid fa-circle-check"></i> Clear &amp; Resolve Hazard
      </button>
    </div>
  `;
}

function createVehiclePopup(v) {
  return `
    <div class="popup-card">
      <div class="popup-header">
        <span class="popup-title">Fleet ${v.id}</span>
        <span class="badge ${v.status === "On Time" ? "badge-green" : v.status === "Diverted" ? "badge-teal" : "badge-red"}">${v.status}</span>
      </div>
      <div class="popup-row"><span>Driver:</span> <span>${v.driver}</span></div>
      <div class="popup-row"><span>Cargo:</span> <span>${v.cargo}</span></div>
      <div class="popup-row"><span>Speed:</span> <span>${v.speed}</span></div>
      <div class="popup-row"><span>Route:</span> <span>${v.assignedNh || (v.routeType === "alternate" ? "Recommended NH" : "Alternate NH")}</span></div>
    </div>
  `;
}

function renderVehicleMarkers() {
  if (!state.map || !MOCK_DATA.vehicles) return;
  MOCK_DATA.vehicles.forEach((v, idx) => {
    let lat = typeof v.lat === "number" && !isNaN(v.lat) ? v.lat : 26.1445;
    let lng = typeof v.lng === "number" && !isNaN(v.lng) ? v.lng : 91.7362;

    let dup = 0;
    for (let i = 0; i < idx; i++) {
      const other = MOCK_DATA.vehicles[i];
      if (Math.hypot(lat - (other.lat || 0), lng - (other.lng || 0)) < 0.015) dup++;
    }
    if (dup > 0) {
      const ang = (dup * Math.PI) / 3;
      lat += Math.sin(ang) * 0.008;
      lng += Math.cos(ang) * 0.008;
    }

    let marker = state.layers.vehicleMarkers[v.id];
    if (!marker) {
      marker = L.marker([lat, lng], { icon: createVehicleIcon(v.status, v.id) })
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
      if (marker.isPopupOpen()) marker.getPopup().setContent(createVehiclePopup(v));
    }
  });
}

// ==========================================================================
// 7. Dispatch Generator, Simulation & Cargo Control
// ==========================================================================
function findClosestRouteStep(lat, lng, route) {
  let minIdx = 0;
  let minDist = Infinity;
  for (let i = 0; i < route.length; i++) {
    const d = Math.hypot(lat - route[i][0], lng - route[i][1]);
    if (d < minDist) {
      minDist = d;
      minIdx = i;
    }
  }
  return minIdx;
}

function populateDispatchDriverSelect() {
  const selectEl = document.getElementById("inputDriverSelect");
  if (!selectEl) return;
  const cur = selectEl.value;
  selectEl.innerHTML = "";
  MOCK_DATA.vehicles.forEach((v) => {
    const opt = document.createElement("option");
    opt.value = v.id;
    opt.textContent = `${v.driver} (${v.id} - ${v.licensePlate || "AS-01-GC-4920"})`;
    selectEl.appendChild(opt);
  });
  const regOpt = document.createElement("option");
  regOpt.value = "__REGISTER_NEW__";
  regOpt.textContent = "+ Register New Driver...";
  selectEl.appendChild(regOpt);

  if (cur && MOCK_DATA.vehicles.some((v) => v.id === cur)) selectEl.value = cur;
  else if (MOCK_DATA.vehicles.length) selectEl.value = MOCK_DATA.vehicles[0].id;
  syncDispatchFormWithSelectedDriver();
}

function syncDispatchFormWithSelectedDriver() {
  const selectEl = document.getElementById("inputDriverSelect");
  const vehicleInput = document.getElementById("inputVehicleId");
  const cargoSelect = document.getElementById("inputCargoType");
  if (!selectEl || !selectEl.value) return;

  if (selectEl.value === "__REGISTER_NEW__") {
    openDriverRegisterModal();
    if (MOCK_DATA.vehicles.length) {
      selectEl.value = MOCK_DATA.vehicles[0].id;
      syncDispatchFormWithSelectedDriver();
    }
    return;
  }

  const v = MOCK_DATA.vehicles.find((item) => item.id === selectEl.value);
  if (v) {
    if (vehicleInput) vehicleInput.value = v.id;
    if (cargoSelect && v.cargo && Array.from(cargoSelect.options).some((o) => o.value === v.cargo)) {
      cargoSelect.value = v.cargo;
    }
  }
}

async function handleUserDispatchSubmit(e) {
  e.preventDefault();
  const source = readLocationValue("inputSource", "inputSourceCustom");
  const destination = readLocationValue("inputDestination", "inputDestinationCustom");
  const preference = document.getElementById("inputPreference")?.value || "Safest";
  const driverSelect = document.getElementById("inputDriverSelect");
  const cargoType = document.getElementById("inputCargoType")?.value || "Emergency Cargo";

  if (!driverSelect || !driverSelect.value || driverSelect.value === "__REGISTER_NEW__") {
    showToast("Please select a valid registered driver", "danger");
    return;
  }

  const routeData = await predictAndRenderRoute(source, destination, preference, false);
  if (!routeData) return;

  const rec = routeData.recommended_road;
  const v = MOCK_DATA.vehicles.find((item) => item.id === driverSelect.value);
  if (!v) return;

  const routeCoords = state.currentRecommendedCoords || rec.path_coordinates;
  const startPos = routeCoords[0] || [routeData.source.latitude, routeData.source.longitude];

  v.cargo = cargoType;
  v.routeType = "alternate";
  v.assignedNh = rec.nh_number;
  v.currentStep = 0;
  v.status = rec.risk_level === "CRITICAL" ? "Delayed" : "Diverted";
  v.lat = startPos[0];
  v.lng = startPos[1];

  try {
    await fetch(
      `${API_BASE_URL}/api/vehicles/${encodeURIComponent(v.id)}/location?latitude=${encodeURIComponent(v.lat)}&longitude=${encodeURIComponent(v.lng)}`,
      { method: "PUT" }
    );
    await fetch(
      `${API_BASE_URL}/api/vehicles/${encodeURIComponent(v.id)}/status?status=${encodeURIComponent(v.status === "Diverted" ? "DIVERTED" : "DELAYED")}&speed=52`,
      { method: "PUT" }
    );
  } catch (_) {}

  renderVehicleMarkers();
  renderFleetList();
  renderCargoSelectOptions();
  updateDashboardMetrics();

  MOCK_DATA.alerts.unshift({
    id: `ALT-${Date.now()}`,
    timestamp: "Just Now",
    road: `${routeData.source.city} → ${routeData.destination.city} (${rec.nh_number})`,
    severity: rec.risk_level === "LOW" ? "Clear" : rec.risk_level === "MEDIUM" ? "High Delay" : "Blocked",
    desc: `Dispatched ${v.driver} (${v.id}) with ${cargoType} on ${rec.nh_number}. Risk: ${rec.risk_level} (${rec.risk_score}%).`,
  });
  renderAlertsFeed();

  showToast(
    `Dispatched ${v.driver} (${v.id}) via ${rec.nh_number} — ${rec.risk_level} Risk (${rec.risk_score}%)`,
    rec.risk_level === "CRITICAL" ? "danger" : "success"
  );
}

function toggleSimulation() {
  state.simulation.isRunning = !state.simulation.isRunning;
  const btn = document.getElementById("simToggleBtn");
  if (!btn) return;
  if (state.simulation.isRunning) {
    btn.innerHTML = `<i class="fa-solid fa-pause"></i> <span id="simBtnText">Pause Simulation</span>`;
    btn.className = "btn btn-amber btn-sim";
    if (state.simulation.intervalId) clearInterval(state.simulation.intervalId);
    state.simulation.intervalId = setInterval(stepVehicleSimulation, state.simulation.speedMs);
    showToast("Vehicle telemetry simulation active", "success");
  } else {
    btn.innerHTML = `<i class="fa-solid fa-play"></i> <span id="simBtnText">Start Simulation</span>`;
    btn.className = "btn btn-primary btn-sim";
    if (state.simulation.intervalId) clearInterval(state.simulation.intervalId);
    state.simulation.intervalId = null;
    showToast("Vehicle simulation paused", "info");
  }
}

function stepVehicleSimulation() {
  MOCK_DATA.vehicles.forEach((v) => {
    const route = v.routeType === "alternate" ? MOCK_DATA.alternateRoute : MOCK_DATA.primaryRoute;
    if (!route || !route.length) return;
    if (typeof v.currentStep !== "number" || isNaN(v.currentStep)) {
      v.currentStep = findClosestRouteStep(v.lat || route[0][0], v.lng || route[0][1], route);
    }
    const stepSize = route.length > 300 ? 15 : 1;
    v.currentStep = (v.currentStep + stepSize) % route.length;
    const pos = route[v.currentStep];
    if (pos) {
      v.lat = pos[0];
      v.lng = pos[1];
    }
  });
  renderVehicleMarkers();
  renderFleetList();
}

function renderCargoSelectOptions() {
  const selectEl = document.getElementById("cargoRouteSelect");
  if (!selectEl) return;
  const cur = selectEl.value;
  selectEl.innerHTML = "";
  MOCK_DATA.vehicles.forEach((v) => {
    const opt = document.createElement("option");
    opt.value = v.id;
    const label = v.assignedNh || (v.routeType === "alternate" ? "Recommended NH" : "Alternate NH");
    opt.textContent = `${v.id} - ${v.cargo} [Driver: ${v.driver}] (${label})`;
    selectEl.appendChild(opt);
  });
  if (cur && MOCK_DATA.vehicles.some((v) => v.id === cur)) selectEl.value = cur;
}

function assignSelectedCargoRoute(targetRouteType) {
  const selectEl = document.getElementById("cargoRouteSelect");
  if (!selectEl || !selectEl.value) return;
  const v = MOCK_DATA.vehicles.find((item) => item.id === selectEl.value);
  if (!v) return;

  const targetRoute = targetRouteType === "alternate" ? MOCK_DATA.alternateRoute : MOCK_DATA.primaryRoute;
  const pos = targetRoute[Math.floor(targetRoute.length * 0.25)] || targetRoute[0];
  v.routeType = targetRouteType;
  v.lat = pos[0];
  v.lng = pos[1];
  v.status = targetRouteType === "alternate" ? "Diverted" : "On Time";

  const recNh = state.lastRouteResult?.recommended_road?.nh_number || "NH-27";
  const altNh = state.lastRouteResult?.alternate_routes?.[0]?.nh_number || "NH-6";
  v.assignedNh = targetRouteType === "alternate" ? recNh : altNh;

  renderVehicleMarkers();
  renderFleetList();
  renderCargoSelectOptions();
  updateDashboardMetrics();
  state.map?.flyTo([v.lat, v.lng], 10, { duration: 0.8 });
  showToast(`Cargo ${v.id} assigned to ${v.assignedNh}`, "success");
}

// ==========================================================================
// 8. Dashboard Metrics, Fleet, Alerts & Driver Portal
// ==========================================================================
function updateDashboardMetrics() {
  const onTime = MOCK_DATA.vehicles.filter((v) => v.status === "On Time").length;
  const diverted = MOCK_DATA.vehicles.filter((v) => v.status === "Diverted").length;
  const delayed = MOCK_DATA.vehicles.filter((v) => v.status === "Delayed").length;

  const setTxt = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setTxt("metricFleetCount", `${MOCK_DATA.vehicles.length} Trucks`);
  setTxt("metricOnTimeCount", `${onTime} ${onTime === 1 ? "Truck" : "Trucks"}`);
  setTxt("metricDivertedCount", `${diverted} ${diverted === 1 ? "Truck" : "Trucks"}`);
  setTxt("metricDelayedCount", `${delayed} ${delayed === 1 ? "Truck" : "Trucks"}`);
  setTxt("metricAlertCount", `${MOCK_DATA.alerts.length} Alerts`);
}

function renderFleetList() {
  const fleetListEl = document.getElementById("fleetList");
  if (!fleetListEl) return;
  fleetListEl.innerHTML = "";
  MOCK_DATA.vehicles.forEach((v) => {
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
      <span class="badge ${v.status === "On Time" ? "badge-green" : v.status === "Diverted" ? "badge-teal" : "badge-red"}">${v.status}</span>
    `;
    card.addEventListener("click", () => {
      state.map?.flyTo([v.lat, v.lng], 11, { duration: 1.0 });
      state.layers.vehicleMarkers[v.id]?.openPopup();
    });
    fleetListEl.appendChild(card);
  });
}

function renderAlertsFeed() {
  const feedEl = document.getElementById("alertsFeed");
  if (!feedEl) return;
  feedEl.innerHTML = "";
  MOCK_DATA.alerts.forEach((alert) => {
    let sevClass = "severity-blocked";
    let badgeClass = "badge-red";
    if (alert.severity === "High Delay") {
      sevClass = "severity-high-delay";
      badgeClass = "badge-amber";
    } else if (alert.severity === "Clear" || alert.severity === "Minor Risk") {
      sevClass = "severity-clear";
      badgeClass = "badge-green";
    }

    const item = document.createElement("div");
    item.className = `alert-item ${sevClass}`;
    item.innerHTML = `
      <div class="alert-header-row">
        <span class="alert-road">${alert.road}</span>
        <div class="alert-badge-group">
          <span class="badge ${badgeClass}">${alert.severity.toUpperCase()}</span>
          <button class="btn-clear-alert" title="Clear this incident"><i class="fa-solid fa-circle-check"></i> Clear</button>
        </div>
      </div>
      <div class="alert-desc">${alert.desc}</div>
      <div class="alert-time"><i class="fa-regular fa-clock"></i> ${alert.timestamp}</div>
    `;
    item.querySelector(".btn-clear-alert")?.addEventListener("click", (e) => {
      e.stopPropagation();
      removeIncident(alert.id);
    });
    feedEl.appendChild(item);
  });
  updateDashboardMetrics();
}

function removeIncident(alertId) {
  const idx = MOCK_DATA.alerts.findIndex((a) => a.id === alertId);
  if (idx !== -1) MOCK_DATA.alerts.splice(idx, 1);
  const mIdx = state.layers.hazardMarkers.findIndex((m) => m.alertId === alertId);
  if (mIdx !== -1) {
    state.map?.removeLayer(state.layers.hazardMarkers[mIdx]);
    state.layers.hazardMarkers.splice(mIdx, 1);
  }
  renderAlertsFeed();
  showToast("Incident alert cleared", "success");
}

function populateLoginDriverSelect() {
  const sel1 = document.getElementById("loginDriverSelect");
  const sel2 = document.getElementById("landingDriverSelect");
  [sel1, sel2].forEach((sel) => {
    if (!sel) return;
    sel.innerHTML = "";
    MOCK_DATA.vehicles.forEach((v) => {
      const opt = document.createElement("option");
      opt.value = v.id;
      opt.textContent = `${v.id} - ${v.driver} (${v.licensePlate || "Vehicle"})`;
      sel.appendChild(opt);
    });
  });
}

function renderDriverPortal(driverId) {
  const v = MOCK_DATA.vehicles.find((item) => item.id === driverId);
  if (!v) return;
  document.getElementById("driverPortalName").textContent = v.driver;
  document.getElementById("driverPortalAge").textContent = `${v.age || 34} yrs`;
  document.getElementById("driverPortalVehicleId").textContent = v.id;
  document.getElementById("driverPortalPlate").textContent = v.licensePlate || "AS-01-GC-4920";
  document.getElementById("driverPortalCargo").textContent = v.cargo;
  document.getElementById("driverPortalRoute").textContent =
    v.assignedNh || (v.routeType === "alternate" ? "NH-27 Alternate Bypass" : "NH-6 Primary Corridor");

  const statusBadge = document.getElementById("driverPortalStatus");
  if (statusBadge) {
    statusBadge.textContent = v.status.toUpperCase();
    statusBadge.className = `badge ${v.status === "On Time" ? "badge-green" : v.status === "Diverted" ? "badge-teal" : "badge-red"}`;
  }

  const riskVal = document.getElementById("driverPortalRiskVal");
  if (riskVal) {
    if (v.routeType === "alternate") {
      riskVal.textContent = "LOW RISK";
      riskVal.className = "badge badge-green";
    } else {
      riskVal.textContent = "CRITICAL LANDSLIDE RISK";
      riskVal.className = "badge badge-red";
    }
  }

  const feedEl = document.getElementById("driverAlertsFeed");
  if (feedEl) {
    feedEl.innerHTML = "";
    MOCK_DATA.alerts.forEach((alert) => {
      const item = document.createElement("div");
      item.className = `alert-item ${alert.severity === "Blocked" ? "severity-blocked" : "severity-high-delay"}`;
      item.innerHTML = `
        <div class="alert-header-row">
          <span class="alert-road">${alert.road}</span>
          <span class="badge ${alert.severity === "Blocked" ? "badge-red" : "badge-amber"}">${alert.severity.toUpperCase()}</span>
        </div>
        <div class="alert-desc">${alert.desc}</div>
      `;
      feedEl.appendChild(item);
    });
  }
}

// ==========================================================================
// 9. Modals & Incident Form
// ==========================================================================
function openReportModal() {
  document.getElementById("reportModal")?.classList.add("active");
}
function closeReportModal() {
  document.getElementById("reportModal")?.classList.remove("active");
}
function openDriverRegisterModal() {
  closeLoginModal();
  closeLoginLandingPage();
  document.getElementById("driverRegisterModal")?.classList.add("active");
}
function closeDriverRegisterModal() {
  document.getElementById("driverRegisterModal")?.classList.remove("active");
}

async function handleDriverRegistration(e) {
  e.preventDefault();
  const name = document.getElementById("regDriverName").value.trim();
  const age = document.getElementById("regDriverAge").value.trim();
  const driverId = document.getElementById("regDriverId").value.trim().toUpperCase();
  const plate = document.getElementById("regLicensePlate").value.trim().toUpperCase();
  const phone = document.getElementById("regDriverPhone").value.trim();
  if (!name || !age || !driverId || !plate) return;

  const newVehicle = {
    id: driverId,
    driver: name,
    age: parseInt(age, 10),
    licensePlate: plate,
    phone: phone || "+91 98765 00000",
    cargo: "Medicine & Vaccine Supplies",
    speed: "45 km/h",
    routeType: "alternate",
    currentStep: 0,
    status: "Diverted",
    lat: 26.1445,
    lng: 91.7362,
  };

  try {
    await fetch(`${API_BASE_URL}/api/vehicles/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        vehicle_id: driverId,
        driver_name: name,
        latitude: 26.1445,
        longitude: 91.7362,
        destination: "Silchar",
        cargo: "Medicine & Vaccine Supplies",
        status: "DIVERTED",
        speed: 45,
      }),
    });
  } catch (_) {}

  const idx = MOCK_DATA.vehicles.findIndex((v) => v.id === driverId);
  if (idx !== -1) MOCK_DATA.vehicles[idx] = newVehicle;
  else MOCK_DATA.vehicles.push(newVehicle);

  renderVehicleMarkers();
  renderFleetList();
  renderCargoSelectOptions();
  populateLoginDriverSelect();
  populateDispatchDriverSelect();
  document.getElementById("driverRegisterForm")?.reset();
  closeDriverRegisterModal();
  showToast(`Driver ${name} (${driverId}) registered!`, "success");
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
    showToast("Please enter valid coordinates", "danger");
    return;
  }

  const alertId = `ALT-${Date.now()}`;
  const marker = L.marker([lat, lng], {
    icon: createPinIcon(severity === "Minor Risk" ? "pin-green" : severity === "High Delay" ? "pin-amber" : "pin-hazard", "fa-triangle-exclamation"),
  })
    .addTo(state.map)
    .bindPopup(createHazardPopup({ id: alertId, title: `${type} Hazard`, severity, cause: desc || "Field report", statusText: landmark }));
  marker.alertId = alertId;
  state.layers.hazardMarkers.push(marker);

  MOCK_DATA.alerts.unshift({
    id: alertId,
    timestamp: "Just Now",
    road: landmark,
    severity,
    desc: `${type}: ${desc || "Reported by field operator."}`,
  });
  renderAlertsFeed();
  document.getElementById("incidentForm")?.reset();
  closeReportModal();
  state.map?.flyTo([lat, lng], 11);
  showToast(`Hazard alert broadcasted for ${landmark}`, "danger");
}

function toggleFullMap() {
  state.isFullMap = !state.isFullMap;
  const mainContainer = document.getElementById("mainContainer");
  const btn = document.getElementById("fullMapToggleBtn");
  if (state.isFullMap) {
    mainContainer?.classList.add("full-map");
    if (btn) btn.innerHTML = `<i class="fa-solid fa-compress"></i> <span>Show Dashboard</span>`;
  } else {
    mainContainer?.classList.remove("full-map");
    if (btn) btn.innerHTML = `<i class="fa-solid fa-expand"></i> <span>Full Map</span>`;
  }
  setTimeout(() => state.map?.invalidateSize(), 200);
}

// ==========================================================================
// 10. Event Listeners
// ==========================================================================
function addSafeEventListener(id, eventName, handler) {
  const el = typeof id === "string" ? document.getElementById(id) : id;
  if (el) el.addEventListener(eventName, handler);
}

function initUIEventListeners() {
  // Auth Page Events
  addSafeEventListener("authTabSignin", "click", () => switchAuthTab("signin"));
  addSafeEventListener("authTabSignup", "click", () => switchAuthTab("signup"));
  addSafeEventListener("authSigninForm", "submit", handleSignInSubmit);
  addSafeEventListener("authSignupForm", "submit", handleSignUpSubmit);
  addSafeEventListener("toggleSigninPwdBtn", "click", () => {
    const inp = document.getElementById("authSigninPassword");
    if (inp) inp.type = inp.type === "password" ? "text" : "password";
  });
  addSafeEventListener("authSignupRole", "change", (e) => {
    const grp = document.getElementById("authSignupVehicleGroup");
    if (grp) grp.classList.toggle("hidden", e.target.value !== "driver");
  });
  addSafeEventListener("landingLoginCompanyBtn", "click", () => quickDemoSignIn("dispatcher"));
  addSafeEventListener("landingLoginDriverBtn", "click", () => quickDemoSignIn("driver"));
  addSafeEventListener("openLoginLandingBtn", "click", logoutUser);

  // Workspace Tabs
  const tabBtns = document.querySelectorAll(".tab-btn");
  tabBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      tabBtns.forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-content").forEach((tc) => tc.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(btn.getAttribute("data-tab"))?.classList.add("active");
      setTimeout(() => state.map?.invalidateSize(), 150);
    });
  });

  // Source & Destination Selectors (Tab 1 & Tab 2)
  addSafeEventListener("inputSource", "change", () => {
    toggleCustomCityInput("inputSource", "inputSourceCustom");
    syncRouteSelectors("input", "opt");
  });
  addSafeEventListener("inputDestination", "change", () => {
    toggleCustomCityInput("inputDestination", "inputDestinationCustom");
    syncRouteSelectors("input", "opt");
  });
  addSafeEventListener("optSource", "change", () => {
    toggleCustomCityInput("optSource", "optSourceCustom");
    syncRouteSelectors("opt", "input");
  });
  addSafeEventListener("optDestination", "change", () => {
    toggleCustomCityInput("optDestination", "optDestinationCustom");
    syncRouteSelectors("opt", "input");
  });

  addSafeEventListener("dispatchSwapBtn", "click", () => {
    swapLocations("inputSource", "inputDestination", "inputSourceCustom", "inputDestinationCustom");
    syncRouteSelectors("input", "opt");
  });
  addSafeEventListener("optSwapBtn", "click", () => {
    swapLocations("optSource", "optDestination", "optSourceCustom", "optDestinationCustom");
    syncRouteSelectors("opt", "input");
  });

  addSafeEventListener("previewDispatchRouteBtn", "click", () => {
    const src = readLocationValue("inputSource", "inputSourceCustom");
    const dst = readLocationValue("inputDestination", "inputDestinationCustom");
    const pref = document.getElementById("inputPreference")?.value || "Safest";
    predictAndRenderRoute(src, dst, pref, false);
  });

  addSafeEventListener("optPredictBtn", "click", () => {
    const src = readLocationValue("optSource", "optSourceCustom");
    const dst = readLocationValue("optDestination", "optDestinationCustom");
    const pref = document.getElementById("optPreference")?.value || "Safest";
    predictAndRenderRoute(src, dst, pref, false);
  });

  // Dispatch Form & Driver Select
  addSafeEventListener("inputDriverSelect", "change", syncDispatchFormWithSelectedDriver);
  addSafeEventListener("userDispatchForm", "submit", handleUserDispatchSubmit);
  addSafeEventListener("assignCargoAltBtn", "click", () => assignSelectedCargoRoute("alternate"));
  addSafeEventListener("assignCargoPrimaryBtn", "click", () => assignSelectedCargoRoute("primary"));

  // 6-Factor ML Predictor Events
  ["mlRainfall", "mlTemperature", "mlElevation", "mlSlope", "mlLandslideProb"].forEach((id) => {
    addSafeEventListener(id, "input", syncMLInputLabels);
    addSafeEventListener(id, "change", runMLPrediction);
  });
  addSafeEventListener("mlTrafficDensity", "change", runMLPrediction);
  addSafeEventListener("mlRoadCondition", "change", () => {
    syncLandslideFromCondition();
    runMLPrediction();
  });
  addSafeEventListener("calcRiskBtn", "click", runMLPrediction);
  addSafeEventListener("fetchLiveWeatherBtn", "click", fetchLiveWeatherIntoML);
  document.querySelectorAll(".preset-chip").forEach((chip) => {
    chip.addEventListener("click", () => applyMLPreset(chip.getAttribute("data-preset")));
  });

  // Map, Simulation & Modals
  addSafeEventListener("fullMapToggleBtn", "click", toggleFullMap);
  addSafeEventListener("mapFullToggleQuickBtn", "click", toggleFullMap);
  addSafeEventListener("simToggleBtn", "click", toggleSimulation);
  addSafeEventListener("recenterMapBtn", "click", () => {
    state.map?.flyTo([25.6, 92.2], 7, { duration: 1.0 });
  });
  addSafeEventListener("openReportModalBtn2", "click", openReportModal);
  addSafeEventListener("closeReportModalBtn", "click", closeReportModal);
  addSafeEventListener("cancelReportBtn", "click", closeReportModal);
  addSafeEventListener("incidentForm", "submit", handleIncidentFormSubmit);
  addSafeEventListener("pickLocationBtn", "click", () => {
    closeReportModal();
    state.pickLocationMode = true;
    const mapEl = document.getElementById("map");
    if (mapEl) mapEl.style.cursor = "crosshair";
    showToast("Click anywhere on the map to pick coordinates...", "info");
  });

  addSafeEventListener("companyRegisterDriverBtn", "click", openDriverRegisterModal);
  addSafeEventListener("closeDriverRegisterModalBtn", "click", closeDriverRegisterModal);
  addSafeEventListener("cancelDriverRegisterBtn", "click", closeDriverRegisterModal);
  addSafeEventListener("driverRegisterForm", "submit", handleDriverRegistration);
  addSafeEventListener("driverReportHazardBtn", "click", openReportModal);
  addSafeEventListener("driverCenterTruckBtn", "click", () => {
    if (state.currentUser.driverId) enterDriverPortal(state.currentUser.driverId);
  });
}

function showToast(message, type = "info") {
  const container = document.getElementById("toastContainer");
  if (!container) return;
  const toast = document.createElement("div");
  const toastClass = type === "danger" ? "toast-danger" : type === "success" ? "toast-success" : "toast-info";
  const icon = type === "danger" ? "fa-triangle-exclamation" : type === "success" ? "fa-circle-check" : "fa-circle-info";
  toast.className = `toast ${toastClass}`;
  toast.innerHTML = `<i class="fa-solid ${icon}"></i> <span>${message}</span>`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transition = "all 0.3s ease";
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}
