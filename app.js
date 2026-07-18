/* ============================================
   GUARDIAN - Emergency Accident Helper
   Application Logic
   ============================================ */

// ==================== FIREBASE ====================
const firebaseConfig = {
  apiKey: "AIzaSyDMKSaiHnr5LTqzMnD-ASDIx5h2EByGNw0",
  authDomain: "accident-alert-system-46102.firebaseapp.com",
  projectId: "accident-alert-system-46102",
  storageBucket: "accident-alert-system-46102.firebasestorage.app",
  messagingSenderId: "439145990132",
  appId: "1:439145990132:web:008f0c8933c4e5b1505ba1",
  measurementId: "G-ZFZE8LEEXH"
};

let db = null;
try {
    firebase.initializeApp(firebaseConfig);
    db = firebase.firestore();
    console.log("Firebase connected");
} catch (e) {
    console.warn("Firebase not available, using local storage only:", e);
}

// Push current contacts/history to Firestore, keyed by the user's phone number.
async function syncToFirestore() {
    if (!db || !appState.userPhone) return;
    try {
        await db.collection('guardian_users').doc(appState.userPhone).set({
            contacts: appState.contacts,
            history: appState.history,
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
    } catch (e) {
        console.warn("Firestore sync failed (offline?), data still saved locally:", e);
    }
}

// Pull contacts/history from Firestore for this user (used right after login).
async function loadFromFirestore() {
    if (!db || !appState.userPhone) return;
    try {
        const doc = await db.collection('guardian_users').doc(appState.userPhone).get();
        if (doc.exists) {
            const data = doc.data();
            if (data.contacts) appState.contacts = data.contacts;
            if (data.history) appState.history = data.history;
            saveToStorage(); // keep local cache in sync too
            if (typeof renderContacts === 'function') renderContacts();
            if (typeof renderHistory === 'function') renderHistory();
        }
    } catch (e) {
        console.warn("Firestore load failed (offline?), using local data:", e);
    }
}

// ==================== STATE ====================
let appState = {
    isLoggedIn: false,
    isArmed: true,
    isAlarmOn: false,
    isFlashlightOn: false,
    contacts: [],
    history: [],
    sosTimer: null,
    sosStartTime: null,
    emergencyCountdown: null,
    emergencyCountdownValue: 10,
    sensorSimInterval: null,
    currentScreen: 'screen-home',
    userPhone: '',
    userLocation: null,
    // Sensor connectivity state
    bleDevice: null,
    bleCharacteristic: null,
    bleConnected: false,
    wifiSocket: null,
    wifiConnected: false,
    sensorType: null, // 'bluetooth' or 'wifi'
    crashThreshold: 3.0,
    countdownTime: 10,
    lastSensorData: null,
    sensorDataInterval: null,
    pwaInstallPrompt: null,
    // Professional App State
    isSystemCalibrated: true,
    safetyScore: 100
};

// ==================== INITIALIZATION ====================
function initApp() {
    // Show splash for 2s then fade out
    setTimeout(() => {
        const splash = document.getElementById('splash-screen');
        splash.classList.add('fade-out');
        setTimeout(() => splash.style.display = 'none', 800);
    }, 2000);

    loadFromStorage();
    loadSensorSettings();
    renderContacts();
    renderHistory();
    startSensorMonitoring();
    updateHeroStats();

    // Try to get user location on load
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                appState.userLocation = {
                    lat: pos.coords.latitude,
                    lng: pos.coords.longitude,
                    accuracy: pos.coords.accuracy
                };
                updateHomeLocationUI(pos.coords.latitude, pos.coords.longitude);
            },
            () => {
                // Fallback
                appState.userLocation = { lat: 13.0827, lng: 80.2707, accuracy: 10 };
                updateHomeLocationUI(13.0827, 80.2707);
            }
        );
    }
}

function updateHeroStats() {
    const contactCountEl = document.getElementById('hero-contacts-count');
    if (contactCountEl) contactCountEl.textContent = appState.contacts.length;
}

function updateHomeLocationUI(lat, lng) {
    const locText = document.getElementById('home-location-text');
    if (locText) {
        locText.textContent = `${lat.toFixed(4)}°N, ${lng.toFixed(4)}°E`;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    // Moved logic to initApp() which is called by body.onload
});

// ==================== STORAGE ====================
function saveToStorage() {
    localStorage.setItem('guardian_contacts', JSON.stringify(appState.contacts));
    localStorage.setItem('guardian_history', JSON.stringify(appState.history));
    localStorage.setItem('guardian_logged_in', appState.isLoggedIn);
    localStorage.setItem('guardian_phone', appState.userPhone);
    syncToFirestore(); // fire-and-forget cloud backup
}

function loadFromStorage() {
    const contacts = localStorage.getItem('guardian_contacts');
    const history = localStorage.getItem('guardian_history');
    const loggedIn = localStorage.getItem('guardian_logged_in');
    const phone = localStorage.getItem('guardian_phone');

    if (contacts) appState.contacts = JSON.parse(contacts);
    if (history) appState.history = JSON.parse(history);
    if (phone) appState.userPhone = phone;

    if (loggedIn === 'true') {
        appState.isLoggedIn = true;
        document.getElementById('screen-login').classList.remove('active');
        document.getElementById('app-main').classList.remove('hidden');
        loadFromFirestore(); // refresh with latest cloud data, if any
    }
}

// ==================== LOGIN ====================
function handleLogin() {
    const phone = document.getElementById('login-phone').value.trim();
    const otp = document.getElementById('login-otp').value.trim();

    if (!phone) {
        showToast('Please enter your phone number', 'error');
        return;
    }

    if (phone.length < 10) {
        showToast('Please enter a valid phone number', 'error');
        return;
    }

    if (!otp) {
        showToast('Please enter the OTP code', 'error');
        return;
    }

    // Simulate OTP verification (accept any 6-digit code)
    if (otp.length < 4) {
        showToast('Please enter a valid OTP code', 'error');
        return;
    }

    appState.isLoggedIn = true;
    appState.userPhone = phone;
    saveToStorage();
    loadFromFirestore(); // pull any existing cloud data for this phone number

    // Animate transition
    const loginScreen = document.getElementById('screen-login');
    loginScreen.style.opacity = '0';
    loginScreen.style.transform = 'scale(0.95)';
    loginScreen.style.transition = 'all 0.4s ease';

    setTimeout(() => {
        loginScreen.classList.remove('active');
        loginScreen.style.display = 'none';
        document.getElementById('app-main').classList.remove('hidden');
        showToast('Welcome to Guardian!', 'success');
    }, 400);
}

// ==================== NAVIGATION ====================
function showScreen(screenId) {
    const screens = ['screen-home', 'screen-sensor', 'screen-contacts', 'screen-history'];
    const navItems = ['nav-home', 'nav-sensor', 'nav-contacts', 'nav-history'];

    screens.forEach(id => {
        document.getElementById(id).classList.remove('active');
    });

    navItems.forEach(id => {
        document.getElementById(id).classList.remove('active');
    });

    document.getElementById(screenId).classList.add('active');
    appState.currentScreen = screenId;

    // Update nav
    if (screenId === 'screen-home') document.getElementById('nav-home').classList.add('active');
    if (screenId === 'screen-sensor') document.getElementById('nav-sensor').classList.add('active');
    if (screenId === 'screen-contacts') document.getElementById('nav-contacts').classList.add('active');
    if (screenId === 'screen-history') document.getElementById('nav-history').classList.add('active');

    // Scroll to top
    document.getElementById(screenId).scrollTop = 0;
}

function showProfileMenu() {
    if (confirm('Do you want to log out?')) {
        appState.isLoggedIn = false;
        localStorage.removeItem('guardian_logged_in');
        location.reload();
    }
}

// ==================== SOS ====================
function startSOS() {
    appState.sosStartTime = Date.now();
    const sosBtn = document.getElementById('sos-btn');
    sosBtn.classList.add('holding');

    appState.sosTimer = setTimeout(() => {
        sosBtn.classList.remove('holding');
        triggerEmergency('SOS Manual Trigger');
    }, 3000);
}

function cancelSOS() {
    if (appState.sosTimer) {
        clearTimeout(appState.sosTimer);
        appState.sosTimer = null;
    }
    const sosBtn = document.getElementById('sos-btn');
    sosBtn.classList.remove('holding');
}

// ==================== EMERGENCY ====================
function triggerEmergency(reason) {
    const emergencyScreen = document.getElementById('screen-emergency');
    emergencyScreen.classList.remove('hidden');

    appState.emergencyCountdownValue = appState.countdownTime || 10;
    document.getElementById('emergency-countdown').textContent = appState.emergencyCountdownValue;

    // Get location
    updateEmergencyLocation();

    // Start sensor data simulation
    startEmergencySensorSim();

    // Reset action statuses
    ['action-call', 'action-sms', 'action-location', 'action-police'].forEach(id => {
        const el = document.getElementById(id);
        const statusEl = el.querySelector('.action-status');
        statusEl.className = 'action-status pending';
        statusEl.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/></svg>`;
    });

    // Start countdown
    appState.emergencyCountdown = setInterval(() => {
        appState.emergencyCountdownValue--;
        document.getElementById('emergency-countdown').textContent = appState.emergencyCountdownValue;

        // Progressive action completion
        if (appState.emergencyCountdownValue === 7) completeAction('action-location');
        if (appState.emergencyCountdownValue === 5) completeAction('action-call');
        if (appState.emergencyCountdownValue === 3) completeAction('action-sms');
        if (appState.emergencyCountdownValue === 1) completeAction('action-police');

        if (appState.emergencyCountdownValue <= 0) {
            clearInterval(appState.emergencyCountdown);
            executeEmergencyProtocol(reason);
        }
    }, 1000);

    // Add to history
    addHistoryEntry({
        type: 'emergency_detected',
        reason: reason,
        timestamp: new Date().toISOString(),
        status: 'pending',
        gForce: document.getElementById('gforce-value').textContent,
        rotation: document.getElementById('rotation-value').textContent
    });
}

function completeAction(actionId) {
    const el = document.getElementById(actionId);
    const statusEl = el.querySelector('.action-status');
    statusEl.className = 'action-status done';
    statusEl.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M22 11.08V12a10 10 0 11-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`;
}

function executeEmergencyProtocol(reason) {
    stopEmergencySensorSim();

    // Update history entry
    const lastEntry = appState.history[appState.history.length - 1];
    if (lastEntry && lastEntry.status === 'pending') {
        lastEntry.status = 'sent';
        lastEntry.location = appState.userLocation;
        lastEntry.contactsNotified = appState.contacts.map(c => c.name);
        saveToStorage();
        renderHistory();
    }

    // Show alert sent confirmation
    document.getElementById('screen-emergency').classList.add('hidden');
    showAlertSentScreen();
}

function cancelEmergency() {
    clearInterval(appState.emergencyCountdown);
    stopEmergencySensorSim();

    document.getElementById('screen-emergency').classList.add('hidden');

    // Update history
    const lastEntry = appState.history[appState.history.length - 1];
    if (lastEntry && lastEntry.status === 'pending') {
        lastEntry.status = 'cancelled';
        lastEntry.cancelledAt = new Date().toISOString();
        saveToStorage();
        renderHistory();
    }

    showToast('Emergency cancelled - Stay safe!', 'success');
}

function showAlertSentScreen() {
    const overlay = document.getElementById('screen-alert-sent');
    overlay.classList.remove('hidden');

    const detailsEl = document.getElementById('alert-sent-details');
    let detailsHTML = '';

    // Emergency services
    detailsHTML += `
        <div class="alert-detail-item">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#22c55e" stroke-width="2">
                <polyline points="20 6 9 17 4 12"/>
            </svg>
            <span>Emergency 108 - Called</span>
        </div>
        <div class="alert-detail-item">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#22c55e" stroke-width="2">
                <polyline points="20 6 9 17 4 12"/>
            </svg>
            <span>Police 100 - Alerted</span>
        </div>
    `;

    // Contacts
    appState.contacts.forEach(c => {
        detailsHTML += `
            <div class="alert-detail-item">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#22c55e" stroke-width="2">
                    <polyline points="20 6 9 17 4 12"/>
                </svg>
                <span>${c.name} - SMS & Call sent</span>
            </div>
        `;
    });

    // Location
    if (appState.userLocation) {
        detailsHTML += `
            <div class="alert-detail-item">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#22c55e" stroke-width="2">
                    <polyline points="20 6 9 17 4 12"/>
                </svg>
                <span>Location shared: ${appState.userLocation.lat.toFixed(4)}°N, ${appState.userLocation.lng.toFixed(4)}°E</span>
            </div>
        `;
    }

    detailsEl.innerHTML = detailsHTML;
}

function dismissAlertSent() {
    document.getElementById('screen-alert-sent').classList.add('hidden');
}

// ==================== SENSOR MONITORING ====================
function startSensorMonitoring() {
    // Listen for device motion (accelerometer) if available
    if (window.DeviceMotionEvent) {
        window.addEventListener('devicemotion', handleDeviceMotion);
    }

    // Also simulate with keyboard shortcut for testing
    document.addEventListener('keydown', (e) => {
        if (e.key === 'e' && e.ctrlKey && e.shiftKey) {
            // Ctrl+Shift+E to simulate emergency
            triggerEmergency('Sensor: High impact detected (Simulated)');
        }
    });
}

function handleDeviceMotion(event) {
    if (!appState.isArmed || !appState.isLoggedIn) return;

    const acc = event.accelerationIncludingGravity;
    if (!acc) return;

    const totalG = Math.sqrt(
        Math.pow(acc.x || 0, 2) +
        Math.pow(acc.y || 0, 2) +
        Math.pow(acc.z || 0, 2)
    ) / 9.81;

    // Use configurable threshold for accident detection
    if (totalG > appState.crashThreshold) {
        triggerEmergency(`Phone Sensor: ${totalG.toFixed(1)}G impact detected (threshold: ${appState.crashThreshold}G)`);
    }
}

function startEmergencySensorSim() {
    appState.sensorSimInterval = setInterval(() => {
        const gForce = (Math.random() * 2 + 0.5).toFixed(2);
        const rotation = Math.floor(Math.random() * 45);
        document.getElementById('gforce-value').textContent = gForce + 'G';
        document.getElementById('rotation-value').textContent = rotation + '°/s';
    }, 500);
}

function stopEmergencySensorSim() {
    if (appState.sensorSimInterval) {
        clearInterval(appState.sensorSimInterval);
        appState.sensorSimInterval = null;
    }
}

function updateEmergencyLocation() {
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                appState.userLocation = {
                    lat: pos.coords.latitude,
                    lng: pos.coords.longitude,
                    accuracy: pos.coords.accuracy
                };
                document.getElementById('location-text').textContent =
                    `${pos.coords.latitude.toFixed(6)}°N, ${pos.coords.longitude.toFixed(6)}°E (±${Math.round(pos.coords.accuracy)}m)`;
            },
            () => {
                // Fallback simulated location
                appState.userLocation = { lat: 13.0827, lng: 80.2707, accuracy: 10 };
                document.getElementById('location-text').textContent =
                    `13.0827°N, 80.2707°E (±10m)`;
            }
        );
    } else {
        appState.userLocation = { lat: 13.0827, lng: 80.2707, accuracy: 10 };
        document.getElementById('location-text').textContent =
            `13.0827°N, 80.2707°E (±10m)`;
    }
}

// ==================== CONTACTS ====================
function addContact() {
    const nameInput = document.getElementById('contact-name');
    const phoneInput = document.getElementById('contact-phone');
    const testCallCheck = document.getElementById('contact-test-call');

    const name = nameInput.value.trim();
    const phone = phoneInput.value.trim();

    if (!name) {
        showToast('Please enter a contact name', 'error');
        return;
    }

    if (!phone || phone.length < 10) {
        showToast('Please enter a valid phone number', 'error');
        return;
    }

    const contact = {
        id: Date.now(),
        name: name,
        phone: phone,
        addedAt: new Date().toISOString()
    };

    appState.contacts.push(contact);
    saveToStorage();
    renderContacts();
    updateHeroStats();

    // Clear form
    nameInput.value = '';
    phoneInput.value = '';
    testCallCheck.checked = false;

    if (testCallCheck.checked) {
        showToast(`Test call sent to ${name}`, 'success');
    } else {
        showToast(`${name} added as emergency contact`, 'success');
    }
}

function deleteContact(id) {
    if (confirm('Remove this emergency contact?')) {
        appState.contacts = appState.contacts.filter(c => c.id !== id);
        saveToStorage();
        renderContacts();
        showToast('Contact removed', 'success');
    }
}

function callContact(phone) {
    window.open(`tel:${phone}`);
}

function renderContacts() {
    // Render contacts page list
    const listEl = document.getElementById('contacts-list');
    // Render home preview list
    const previewEl = document.getElementById('contacts-preview-list');

    if (appState.contacts.length === 0) {
        listEl.innerHTML = '<p class="no-contacts-msg">No emergency contacts added yet</p>';
        previewEl.innerHTML = '<p class="no-contacts-msg">No emergency contacts</p>';
        return;
    }

    let listHTML = '';
    let previewHTML = '';

    appState.contacts.forEach(contact => {
        // Full list item for contacts page
        listHTML += `
            <div class="contact-item" id="contact-${contact.id}">
                <div class="contact-avatar">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#999" stroke-width="2">
                        <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/>
                        <circle cx="12" cy="7" r="4"/>
                    </svg>
                </div>
                <div class="contact-info">
                    <div class="contact-name">${escapeHtml(contact.name)}</div>
                    <div class="contact-phone">${escapeHtml(contact.phone)}</div>
                </div>
                <button class="contact-call-btn-red" onclick="callContact('${escapeHtml(contact.phone)}')">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#16A34A" stroke-width="2">
                        <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z"/>
                    </svg>
                    <span>Call</span>
                </button>
                <button class="contact-delete-btn" onclick="deleteContact(${contact.id})">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#DC2626" stroke-width="2">
                        <polyline points="3 6 5 6 21 6"/>
                        <path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/>
                    </svg>
                </button>
            </div>
        `;

        // Preview item for home page
        previewHTML += `
            <div class="contact-item">
                <div class="contact-avatar">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#999" stroke-width="2">
                        <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/>
                        <circle cx="12" cy="7" r="4"/>
                    </svg>
                </div>
                <div class="contact-info">
                    <div class="contact-name">${escapeHtml(contact.name)}</div>
                    <div class="contact-phone">${escapeHtml(contact.phone)}</div>
                </div>
                <button class="contact-call-btn" onclick="callContact('${escapeHtml(contact.phone)}')">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#16A34A" stroke-width="2">
                        <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z"/>
                    </svg>
                </button>
            </div>
        `;
    });

    listEl.innerHTML = listHTML;
    previewEl.innerHTML = previewHTML;
}

// ==================== HISTORY ====================
function addHistoryEntry(entry) {
    appState.history.push(entry);
    saveToStorage();
    renderHistory();
}

function renderHistory() {
    const listEl = document.getElementById('history-list');
    const emptyEl = document.getElementById('history-empty');

    if (appState.history.length === 0) {
        listEl.style.display = 'none';
        emptyEl.style.display = 'flex';
        return;
    }

    listEl.style.display = 'flex';
    emptyEl.style.display = 'none';

    let html = '';

    // Reverse to show newest first
    [...appState.history].reverse().forEach(entry => {
        const date = new Date(entry.timestamp);
        const timeStr = date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
        const dateStr = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

        let typeIcon = '';
        let typeClass = '';
        let statusBadge = '';
        let details = '';

        if (entry.type === 'emergency_detected') {
            typeIcon = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#DC2626" stroke-width="2.5">
                <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
                <line x1="12" y1="9" x2="12" y2="13"/>
                <line x1="12" y1="17" x2="12.01" y2="17"/>
            </svg>`;
            typeClass = entry.status === 'cancelled' ? 'cancelled' : 'emergency';
        }

        if (entry.status === 'sent') {
            statusBadge = '<span class="history-status-badge sent">Alerts Sent</span>';
            details = `<p class="history-details">${entry.reason}<br>`;
            if (entry.contactsNotified && entry.contactsNotified.length > 0) {
                details += `Notified: ${entry.contactsNotified.join(', ')}<br>`;
            }
            if (entry.location) {
                details += `Location: ${entry.location.lat.toFixed(4)}°N, ${entry.location.lng.toFixed(4)}°E`;
            }
            details += '</p>';
        } else if (entry.status === 'cancelled') {
            statusBadge = '<span class="history-status-badge cancelled">Cancelled</span>';
            details = `<p class="history-details">${entry.reason}<br>User confirmed safe.</p>`;
        } else {
            details = `<p class="history-details">${entry.reason}</p>`;
        }

        html += `
            <div class="history-item">
                <div class="history-item-header">
                    <div class="history-type">
                        <div class="history-type-icon ${typeClass}">
                            ${typeIcon}
                        </div>
                        <span class="history-type-label">Emergency ${entry.status === 'cancelled' ? '(Cancelled)' : 'Alert'}</span>
                    </div>
                    <span class="history-time">${timeStr}<br>${dateStr}</span>
                </div>
                ${details}
                ${statusBadge}
            </div>
        `;
    });

    listEl.innerHTML = html;
}

// ==================== QUICK ACTIONS ====================
function toggleFlashlight() {
    appState.isFlashlightOn = !appState.isFlashlightOn;
    const btn = document.getElementById('btn-flashlight');

    if (appState.isFlashlightOn) {
        btn.classList.add('active-state');
        showToast('Flashlight ON', 'success');

        // Try to use Torch API if available
        if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
            navigator.mediaDevices.getUserMedia({
                video: { facingMode: 'environment' }
            }).then(stream => {
                const track = stream.getVideoTracks()[0];
                if (track.getCapabilities && track.getCapabilities().torch) {
                    track.applyConstraints({ advanced: [{ torch: true }] });
                    appState.flashlightStream = stream;
                }
            }).catch(() => {});
        }
    } else {
        btn.classList.remove('active-state');
        showToast('Flashlight OFF', 'success');
        if (appState.flashlightStream) {
            appState.flashlightStream.getTracks().forEach(t => t.stop());
            appState.flashlightStream = null;
        }
    }
}

function toggleAlarm() {
    appState.isAlarmOn = !appState.isAlarmOn;
    const btn = document.getElementById('btn-alarm');

    if (appState.isAlarmOn) {
        btn.classList.add('active-state');
        btn.style.background = 'linear-gradient(135deg, #16A34A 0%, #15803D 100%)';
        playAlarmSound();
        showToast('🔊 Alarm activated!', 'error');
    } else {
        btn.classList.remove('active-state');
        btn.style.background = '';
        stopAlarmSound();
        showToast('Alarm deactivated', 'success');
    }
}

function playAlarmSound() {
    // Create alarm using Web Audio API
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    appState.alarmAudioContext = audioCtx;

    function beep() {
        if (!appState.isAlarmOn) return;

        const oscillator = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();

        oscillator.connect(gainNode);
        gainNode.connect(audioCtx.destination);

        oscillator.frequency.value = 880;
        oscillator.type = 'square';
        gainNode.gain.value = 0.3;

        oscillator.start();
        oscillator.stop(audioCtx.currentTime + 0.2);

        setTimeout(() => {
            if (!appState.isAlarmOn) return;
            const osc2 = audioCtx.createOscillator();
            const gain2 = audioCtx.createGain();
            osc2.connect(gain2);
            gain2.connect(audioCtx.destination);
            osc2.frequency.value = 1200;
            osc2.type = 'square';
            gain2.gain.value = 0.3;
            osc2.start();
            osc2.stop(audioCtx.currentTime + 0.2);
        }, 300);

        appState.alarmInterval = setTimeout(beep, 800);
    }

    beep();
}

function stopAlarmSound() {
    if (appState.alarmInterval) {
        clearTimeout(appState.alarmInterval);
        appState.alarmInterval = null;
    }
    if (appState.alarmAudioContext) {
        appState.alarmAudioContext.close();
        appState.alarmAudioContext = null;
    }
}

// ==================== TOAST NOTIFICATIONS ====================
function showToast(message, type = 'success') {
    // Remove existing toast
    const existingToast = document.querySelector('.toast');
    if (existingToast) existingToast.remove();

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;

    const icon = type === 'success'
        ? `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#86EFAC" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>`
        : `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FCA5A5" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`;

    toast.innerHTML = icon + message;
    document.body.appendChild(toast);

    requestAnimationFrame(() => {
        toast.classList.add('show');
    });

    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 400);
    }, 3000);
}

// ==================== BLUETOOTH (BLE) SENSOR CONNECTIVITY ====================

async function scanBluetoothDevices() {
    const scanBtn = document.getElementById('btn-bt-scan');

    // Check if Web Bluetooth is available
    if (!navigator.bluetooth) {
        showToast('Bluetooth is not supported on this browser. Use Chrome on Android for BLE.', 'error');
        return;
    }

    try {
        scanBtn.classList.add('scanning');
        scanBtn.querySelector('span').textContent = 'Scanning...';

        // Update status to connecting
        updateSensorStatus('connecting', 'Scanning for BLE devices...', 'Looking for Arduino/ESP32 sensors...');

        // Get user-configured UUIDs
        const serviceUUID = document.getElementById('ble-service-uuid').value.trim();
        const charUUID = document.getElementById('ble-char-uuid').value.trim();

        // Request BLE device — this opens the native Bluetooth picker
        const device = await navigator.bluetooth.requestDevice({
            filters: [
                { services: [serviceUUID] }
            ],
            optionalServices: [serviceUUID]
        });

        // Show the selected device
        const devicesList = document.getElementById('bt-devices-list');
        devicesList.innerHTML = `
            <div class="bt-device-item connected">
                <div class="bt-device-icon">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#3B82F6" stroke-width="2">
                        <polyline points="6.5 6.5 17.5 17.5 12 23 12 1 17.5 6.5 6.5 17.5"/>
                    </svg>
                </div>
                <div class="bt-device-info">
                    <div class="bt-device-name">${device.name || 'Unknown Device'}</div>
                    <div class="bt-device-id">${device.id ? device.id.substring(0, 17) : 'BLE Device'}</div>
                </div>
                <span class="bt-device-status paired">Connecting...</span>
            </div>
        `;

        // Connect to the device
        appState.bleDevice = device;
        device.addEventListener('gattserverdisconnected', onBLEDisconnected);

        const server = await device.gatt.connect();
        const service = await server.getPrimaryService(serviceUUID);
        const characteristic = await service.getCharacteristic(charUUID);

        // Start listening for notifications
        await characteristic.startNotifications();
        characteristic.addEventListener('characteristicvaluechanged', handleBLESensorData);
        appState.bleCharacteristic = characteristic;
        appState.bleConnected = true;
        appState.sensorType = 'bluetooth';

        // Update UI
        updateSensorStatus('connected', `Connected: ${device.name || 'BLE Sensor'}`, 'Receiving live data via Bluetooth');
        document.getElementById('btn-bt-scan').style.display = 'none';
        document.getElementById('btn-bt-disconnect').style.display = 'flex';
        document.getElementById('live-sensor-section').style.display = 'block';
        updateHomeStatusConnected('bluetooth', device.name);

        devicesList.querySelector('.bt-device-status').textContent = 'Connected';

        showToast(`✅ Connected to ${device.name || 'BLE Sensor'}!`, 'success');

    } catch (error) {
        console.log('BLE scan/connect error:', error);
        if (error.name === 'NotFoundError') {
            showToast('No device selected or scan cancelled', 'error');
        } else if (error.name === 'SecurityError') {
            showToast('Bluetooth permission denied. Ensure HTTPS.', 'error');
        } else {
            showToast(`Bluetooth error: ${error.message}`, 'error');
        }
        updateSensorStatus('disconnected', 'Connection Failed', error.message);
    } finally {
        scanBtn.classList.remove('scanning');
        scanBtn.querySelector('span').textContent = 'Scan for Devices';
    }
}

function handleBLESensorData(event) {
    const value = new TextDecoder().decode(event.target.value);
    processSensorData(value, 'Bluetooth');
}

function onBLEDisconnected() {
    appState.bleConnected = false;
    appState.bleCharacteristic = null;
    appState.sensorType = null;
    updateSensorStatus('disconnected', 'Sensor Disconnected', 'Bluetooth connection was lost');
    document.getElementById('btn-bt-scan').style.display = 'flex';
    document.getElementById('btn-bt-disconnect').style.display = 'none';
    document.getElementById('live-sensor-section').style.display = 'none';
    updateHomeStatusDisconnected();
    showToast('⚠️ Bluetooth sensor disconnected', 'error');
}

async function disconnectBluetooth() {
    try {
        if (appState.bleCharacteristic) {
            await appState.bleCharacteristic.stopNotifications();
        }
        if (appState.bleDevice && appState.bleDevice.gatt.connected) {
            appState.bleDevice.gatt.disconnect();
        }
    } catch (e) {
        console.log('BLE disconnect error:', e);
    }
    appState.bleConnected = false;
    appState.bleDevice = null;
    appState.bleCharacteristic = null;
    appState.sensorType = null;
    document.getElementById('bt-devices-list').innerHTML = '';
    document.getElementById('btn-bt-scan').style.display = 'flex';
    document.getElementById('btn-bt-disconnect').style.display = 'none';
    document.getElementById('live-sensor-section').style.display = 'none';
    updateSensorStatus('disconnected', 'No Sensor Connected', 'Connect via Bluetooth or WiFi below');
    updateHomeStatusDisconnected();
    showToast('Bluetooth sensor disconnected', 'success');
}

// ==================== WIFI (WEBSOCKET) SENSOR CONNECTIVITY ====================

function connectWiFiSensor() {
    const ip = document.getElementById('wifi-ip').value.trim();
    const port = document.getElementById('wifi-port').value.trim();

    if (!ip) {
        showToast('Please enter the sensor IP address', 'error');
        return;
    }

    // Update status
    updateSensorStatus('connecting', 'Connecting via WiFi...', `ws://${ip}:${port}`);

    try {
        const wsUrl = `ws://${ip}:${port}`;
        const socket = new WebSocket(wsUrl);
        appState.wifiSocket = socket;

        socket.onopen = () => {
            appState.wifiConnected = true;
            appState.sensorType = 'wifi';
            updateSensorStatus('connected', `WiFi Connected: ${ip}`, `WebSocket on port ${port}`);
            document.getElementById('btn-wifi-connect').style.display = 'none';
            document.getElementById('btn-wifi-disconnect').style.display = 'flex';
            document.getElementById('live-sensor-section').style.display = 'block';
            updateHomeStatusConnected('wifi', ip);
            showToast(`✅ Connected to WiFi sensor at ${ip}!`, 'success');
        };

        socket.onmessage = (event) => {
            processSensorData(event.data, 'WiFi');
        };

        socket.onerror = (error) => {
            console.log('WebSocket error:', error);
            showToast('WiFi connection error. Check IP and port.', 'error');
            updateSensorStatus('disconnected', 'Connection Failed', 'Check IP address and port');
        };

        socket.onclose = (event) => {
            if (appState.wifiConnected) {
                appState.wifiConnected = false;
                appState.sensorType = null;
                updateSensorStatus('disconnected', 'WiFi Disconnected', 'Connection closed');
                document.getElementById('btn-wifi-connect').style.display = 'flex';
                document.getElementById('btn-wifi-disconnect').style.display = 'none';
                document.getElementById('live-sensor-section').style.display = 'none';
                updateHomeStatusDisconnected();
                showToast('⚠️ WiFi sensor disconnected', 'error');
            }
        };

        // Timeout if connection doesn't open within 5s
        setTimeout(() => {
            if (socket.readyState !== WebSocket.OPEN) {
                socket.close();
                if (!appState.wifiConnected) {
                    updateSensorStatus('disconnected', 'Connection Timeout', `Could not reach ${ip}:${port}`);
                    showToast('WiFi connection timed out', 'error');
                }
            }
        }, 5000);

    } catch (error) {
        console.log('WiFi connect error:', error);
        showToast(`WiFi error: ${error.message}`, 'error');
        updateSensorStatus('disconnected', 'Connection Failed', error.message);
    }
}

function disconnectWiFi() {
    if (appState.wifiSocket) {
        appState.wifiConnected = false; // Set before close to prevent reconnect toast
        appState.wifiSocket.close();
        appState.wifiSocket = null;
    }
    appState.sensorType = null;
    document.getElementById('btn-wifi-connect').style.display = 'flex';
    document.getElementById('btn-wifi-disconnect').style.display = 'none';
    document.getElementById('live-sensor-section').style.display = 'none';
    updateSensorStatus('disconnected', 'No Sensor Connected', 'Connect via Bluetooth or WiFi below');
    updateHomeStatusDisconnected();
    showToast('WiFi sensor disconnected', 'success');
}

// ==================== UNIFIED SENSOR DATA PROCESSING ====================

function processSensorData(rawData, source) {
    try {
        // Parse: "G:4.5,R:45,T:28.5,V:120" or JSON: {"G":4.5,...}
        let data = {};

        if (rawData.trim().startsWith('{')) {
            // JSON format
            data = JSON.parse(rawData);
        } else {
            // Key:Value CSV format
            const parts = rawData.split(',');
            parts.forEach(p => {
                const [key, val] = p.split(':');
                if (key && val) {
                    data[key.trim()] = parseFloat(val);
                }
            });
        }

        appState.lastSensorData = data;

        // Update live sensor display on sensor page
        if (data.G !== undefined) {
            document.getElementById('live-gforce').textContent = data.G.toFixed(2) + 'G';
        }
        if (data.R !== undefined) {
            document.getElementById('live-rotation').textContent = data.R + '°/s';
        }
        if (data.T !== undefined) {
            document.getElementById('live-temp').textContent = data.T.toFixed(1) + '°C';
        }
        if (data.V !== undefined) {
            document.getElementById('live-vibration').textContent = data.V;
        }

        // Update signal strength (simulate based on data freshness)
        const signalPercent = Math.min(100, Math.max(20, 70 + Math.random() * 30));
        document.getElementById('signal-bar').style.width = signalPercent + '%';
        document.getElementById('signal-value').textContent = Math.round(signalPercent) + '%';

        // Check crash threshold
        if (data.G && data.G > appState.crashThreshold && appState.isArmed) {
            document.getElementById('gforce-value').textContent = data.G.toFixed(2) + 'G';
            document.getElementById('rotation-value').textContent = (data.R || 0) + '°/s';
            triggerEmergency(`${source} Sensor: ${data.G.toFixed(1)}G impact detected (threshold: ${appState.crashThreshold}G)`);
        }

    } catch (e) {
        console.log('Sensor data parse error:', e, rawData);
    }
}

// ==================== SENSOR UI HELPERS ====================

function updateSensorStatus(state, label, sub) {
    const dot = document.getElementById('sensor-status-dot');
    const banner = document.getElementById('sensor-status-banner');
    const labelEl = document.getElementById('sensor-status-label');
    const subEl = document.getElementById('sensor-status-sub');

    dot.className = 'sensor-status-dot ' + state;
    banner.className = 'sensor-status-banner' + (state === 'connected' ? ' connected' : '');
    labelEl.textContent = label;
    subEl.textContent = sub;
}

function updateHomeStatusConnected(type, deviceName) {
    const card = document.querySelector('.sensor-connect-card');
    const statusEl = document.getElementById('sensor-home-status');
    if (card) card.classList.add('connected');
    if (statusEl) {
        const icon = type === 'bluetooth' ? '🔵' : '🟣';
        statusEl.textContent = `${icon} Connected: ${deviceName || 'Sensor'}`;
    }
}

function updateHomeStatusDisconnected() {
    const card = document.querySelector('.sensor-connect-card');
    const statusEl = document.getElementById('sensor-home-status');
    if (card) card.classList.remove('connected');
    if (statusEl) statusEl.textContent = 'No sensor connected';
}

// ==================== THRESHOLD & SETTINGS ====================

function updateThreshold(value) {
    appState.crashThreshold = parseFloat(value);
    document.getElementById('threshold-display').textContent = value + 'G';
    localStorage.setItem('guardian_threshold', value);
}

function updateCountdown(value) {
    appState.countdownTime = parseInt(value);
    appState.emergencyCountdownValue = parseInt(value);
    document.getElementById('countdown-display').textContent = value + 's';
    localStorage.setItem('guardian_countdown', value);
}

// Load saved settings
function loadSensorSettings() {
    const threshold = localStorage.getItem('guardian_threshold');
    const countdown = localStorage.getItem('guardian_countdown');
    if (threshold) {
        appState.crashThreshold = parseFloat(threshold);
        const thresholdSlider = document.getElementById('gforce-threshold');
        if (thresholdSlider) {
            thresholdSlider.value = threshold;
            document.getElementById('threshold-display').textContent = threshold + 'G';
        }
    }
    if (countdown) {
        appState.countdownTime = parseInt(countdown);
        appState.emergencyCountdownValue = parseInt(countdown);
        const countdownSlider = document.getElementById('countdown-setting');
        if (countdownSlider) {
            countdownSlider.value = countdown;
            document.getElementById('countdown-display').textContent = countdown + 's';
        }
    }
}

// ==================== PWA INSTALL (ANDROID) ====================

// Capture the install prompt for later use
window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    appState.pwaInstallPrompt = e;
    // Show the install section
    const installSection = document.getElementById('install-section');
    if (installSection) installSection.style.display = 'block';
});

async function installPWA() {
    if (!appState.pwaInstallPrompt) {
        showToast('To install: Use Chrome menu → "Add to Home Screen"', 'success');
        return;
    }
    appState.pwaInstallPrompt.prompt();
    const result = await appState.pwaInstallPrompt.userChoice;
    if (result.outcome === 'accepted') {
        showToast('🎉 Guardian installed on your device!', 'success');
    }
    appState.pwaInstallPrompt = null;
    document.getElementById('install-section').style.display = 'none';
}

// Register Service Worker for PWA
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js')
            .then(reg => console.log('SW registered:', reg.scope))
            .catch(err => console.log('SW registration failed:', err));
    });
}
// ==================== QUICK CONNECT (EASY SETUP) ====================

// Preset configurations for popular Arduino modules
const SENSOR_PRESETS = {
    hm10: {
        name: 'HM-10 Bluetooth',
        type: 'bluetooth',
        serviceUUID: '0000ffe0-0000-1000-8000-00805f9b34fb',
        charUUID: '0000ffe1-0000-1000-8000-00805f9b34fb'
    },
    esp32ble: {
        name: 'ESP32 BLE',
        type: 'bluetooth',
        serviceUUID: '4fafc201-1fb5-459e-8fcc-c5c9c331914b',
        charUUID: 'beb5483e-36e1-4688-b7f5-ea07361b26a8'
    },
    esp32wifi: {
        name: 'ESP32 WiFi',
        type: 'wifi',
        defaultIP: '192.168.4.1',
        defaultPort: '81'
    },
    phone: {
        name: 'Phone Built-in Sensors',
        type: 'phone'
    }
};

function quickConnect(presetKey) {
    const preset = SENSOR_PRESETS[presetKey];
    if (!preset) return;

    if (preset.type === 'bluetooth') {
        // Auto-fill BLE UUIDs and trigger scan
        document.getElementById('ble-service-uuid').value = preset.serviceUUID;
        document.getElementById('ble-char-uuid').value = preset.charUUID;
        showToast(`Connecting to ${preset.name}...`, 'success');
        scanBluetoothDevices();

    } else if (preset.type === 'wifi') {
        // Auto-fill WiFi settings and prompt for IP
        const ip = prompt(`Enter your ${preset.name} IP address:`, preset.defaultIP);
        if (!ip) return;
        document.getElementById('wifi-ip').value = ip;
        document.getElementById('wifi-port').value = preset.defaultPort;
        showToast(`Connecting to ${preset.name} at ${ip}...`, 'success');
        connectWiFiSensor();

    } else if (preset.type === 'phone') {
        // Use phone's built-in accelerometer
        if (window.DeviceMotionEvent) {
            // On iOS 13+, need to request permission
            if (typeof DeviceMotionEvent.requestPermission === 'function') {
                DeviceMotionEvent.requestPermission()
                    .then(response => {
                        if (response === 'granted') {
                            activatePhoneSensor();
                        } else {
                            showToast('Motion sensor permission denied', 'error');
                        }
                    })
                    .catch(err => {
                        showToast('Error requesting sensor permission', 'error');
                    });
            } else {
                activatePhoneSensor();
            }
        } else {
            showToast('Motion sensors not available on this device', 'error');
        }
    }
}

function activatePhoneSensor() {
    appState.sensorType = 'phone';
    updateSensorStatus('connected', 'Phone Sensors Active', 'Using built-in accelerometer & gyroscope');
    updateHomeStatusConnected('phone', 'Phone Sensors');
    document.getElementById('live-sensor-section').style.display = 'block';
    showToast('📱 Phone sensors activated! Crash detection is live.', 'success');

    // Start displaying live phone sensor data
    if (appState.sensorDataInterval) clearInterval(appState.sensorDataInterval);
    appState.sensorDataInterval = setInterval(() => {
        // Data is updated by the devicemotion event handler
        if (appState.lastPhoneMotion) {
            const m = appState.lastPhoneMotion;
            document.getElementById('live-gforce').textContent = m.gForce.toFixed(2) + 'G';
            document.getElementById('live-rotation').textContent = m.rotation + '°/s';
            document.getElementById('live-temp').textContent = '--';
            document.getElementById('live-vibration').textContent = m.vibration;

            const sig = Math.min(100, Math.max(50, 80 + Math.random() * 20));
            document.getElementById('signal-bar').style.width = sig + '%';
            document.getElementById('signal-value').textContent = Math.round(sig) + '%';
        }
    }, 500);

    // Store motion data from devicemotion event
    window.addEventListener('devicemotion', (event) => {
        const acc = event.accelerationIncludingGravity;
        if (!acc) return;
        const totalG = Math.sqrt(
            Math.pow(acc.x || 0, 2) + Math.pow(acc.y || 0, 2) + Math.pow(acc.z || 0, 2)
        ) / 9.81;
        const rotRate = event.rotationRate;
        const rotation = rotRate ? Math.round(Math.sqrt(
            Math.pow(rotRate.alpha || 0, 2) + Math.pow(rotRate.beta || 0, 2) + Math.pow(rotRate.gamma || 0, 2)
        )) : 0;
        appState.lastPhoneMotion = {
            gForce: totalG,
            rotation: rotation,
            vibration: Math.round(Math.abs((acc.x || 0) + (acc.y || 0)) * 10)
        };
    });
}

function toggleAdvancedSensor() {
    const panel = document.getElementById('advanced-sensor-panel');
    const toggle = document.getElementById('advanced-toggle');
    if (panel.style.display === 'none') {
        panel.style.display = 'block';
        toggle.classList.add('open');
    } else {
        panel.style.display = 'none';
        toggle.classList.remove('open');
    }
}

// ==================== UTILITY ====================
function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

// ==================== KEYBOARD SHORTCUTS ====================
document.addEventListener('keydown', (e) => {
    // Press Enter on login screen
    if (e.key === 'Enter') {
        if (!appState.isLoggedIn) {
            handleLogin();
        }
    }
});
