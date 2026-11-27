import { db, isFirebaseConfigured } from "./firebase-config.js";
import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  addDoc,
  getDocs,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
  writeBatch
} from "https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js";

// ============================================================================
// KONSTANTEN & STANDARD-KONFIGURATION
// ============================================================================
const TRAIN_ID = "ic1-0707-zh-sg";
const ROUTE_ID = "zh-sg";
const EVENT_ID = "stammtisch-27-nov";

const STORAGE_KEYS = {
  USER_ID: "cc_hsg_user_id",
  PROFILE: "cc_hsg_profile_v1",
  DEMO_STATE: "cc_hsg_demo_store_v1"
};

const INTENT_META = {
  lernen: {
    label: "Lernen",
    actionText: "Zum Lernen dazusetzen",
    badgeClass: "bg-hsg-50 text-hsg-800 border-hsg-200",
    avatarClass: "bg-hsg-100 text-hsg-800",
    icon: "book-open"
  },
  reden: {
    label: "Reden",
    actionText: "Zum Reden dazusetzen",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    avatarClass: "bg-amber-100 text-amber-800",
    icon: "message-circle"
  },
  mitfahren: {
    label: "Nur mitfahren",
    actionText: "Still mitfahren (anonym)",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
    avatarClass: "bg-slate-200 text-slate-700",
    icon: "eye-off"
  }
};

// Realistische Demo-Daten für die automatische Erst-Initialisierung
const INITIAL_PASSENGERS = [
  {
    userId: "seed-mara-k",
    name: "Mara K.",
    study: "Master MBF, 3. Semester",
    intent: "lernen",
    station: "Zürich HB",
    isHost: true,
    joinedAtMs: Date.now() - 1000 * 60 * 35
  },
  {
    userId: "seed-jonas-s",
    name: "Jonas S.",
    study: "BWL, 5. Semester",
    intent: "lernen",
    station: "Winterthur",
    isHost: false,
    joinedAtMs: Date.now() - 1000 * 60 * 24
  },
  {
    userId: "seed-amira-h",
    name: "Amira H.",
    study: "Law & Economics, 3. Semester",
    intent: "reden",
    station: "Zürich HB",
    isHost: false,
    joinedAtMs: Date.now() - 1000 * 60 * 14
  },
  {
    userId: "seed-timon-r",
    name: "Timon R.",
    study: "VWL, 5. Semester",
    intent: "mitfahren",
    station: "Winterthur",
    isHost: false,
    joinedAtMs: Date.now() - 1000 * 60 * 8
  }
];

const INITIAL_RSVPS = [
  { userId: "seed-mara-k", name: "Mara K.", status: "going" },
  { userId: "seed-jonas-s", name: "Jonas S.", status: "going" },
  { userId: "seed-amira-h", name: "Amira H.", status: "going" },
  { userId: "seed-noah-w", name: "Noah W.", status: "going" },
  { userId: "seed-celine-m", name: "Céline M.", status: "maybe" }
];

const INITIAL_MESSAGES = [
  {
    id: "seed-msg-1",
    userId: "seed-mara-k",
    authorName: "Mara K.",
    isHost: true,
    text: "Guten Morgen zusammen! Ich sitze schon im Wagen 7, Oberdeck rechts – vier Plätze sind noch frei.",
    createdAtMs: Date.now() - 1000 * 60 * 22
  },
  {
    id: "seed-msg-2",
    userId: "seed-jonas-s",
    authorName: "Jonas S.",
    isHost: false,
    text: "Perfekt, danke Mara! Steige in Winterthur dazu und bringe die Makro-Zusammenfassung mit.",
    createdAtMs: Date.now() - 1000 * 60 * 15
  },
  {
    id: "seed-msg-3",
    userId: "seed-amira-h",
    authorName: "Amira H.",
    isHost: false,
    text: "Hole mir noch schnell einen Kaffee am HB, bin in 3 Min. im Wagen 7!",
    createdAtMs: Date.now() - 1000 * 60 * 6
  }
];

// ============================================================================
// APP-ZUSTAND
// ============================================================================
const state = {
  useFirestore: isFirebaseConfigured && Boolean(db),
  activeTab: "heute",
  userId: getOrCreateUserId(),
  profile: loadProfileFromLocalStorage(),
  passengers: [],
  rsvps: [],
  messages: [],
  toastTimer: null
};

// ============================================================================
// HILFSFUNKTIONEN
// ============================================================================
function getOrCreateUserId() {
  let id = localStorage.getItem(STORAGE_KEYS.USER_ID);
  if (!id) {
    id = "user-" + Math.random().toString(36).slice(2, 10) + "-" + Date.now().toString(36);
    localStorage.setItem(STORAGE_KEYS.USER_ID, id);
  }
  return id;
}

function loadProfileFromLocalStorage() {
  const defaultProfile = {
    name: "Lea B.",
    study: "BWL, 3. Semester",
    station: "Zürich HB",
    route: "Zürich HB → St. Gallen (HSG)",
    days: ["Mo", "Di", "Do"],
    timeOut: "07:07",
    timeBack: "16:53",
    intent: "lernen",
    isHost: false
  };

  try {
    const raw = localStorage.getItem(STORAGE_KEYS.PROFILE);
    if (!raw) return defaultProfile;
    const parsed = JSON.parse(raw);
    return { ...defaultProfile, ...parsed };
  } catch {
    return defaultProfile;
  }
}

function saveProfileToLocalStorage(profile) {
  localStorage.setItem(STORAGE_KEYS.PROFILE, JSON.stringify(profile));
}

function escapeHtml(str = "") {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function getInitials(name = "") {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "CC";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function formatTime(msOrTimestamp) {
  let date;
  if (!msOrTimestamp) {
    date = new Date();
  } else if (typeof msOrTimestamp.toDate === "function") {
    date = msOrTimestamp.toDate();
  } else if (typeof msOrTimestamp === "number") {
    date = new Date(msOrTimestamp);
  } else {
    date = new Date();
  }
  return date.toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" });
}

function showToast(message) {
  const box = document.getElementById("toast-box");
  const msgEl = document.getElementById("toast-message");
  if (!box || !msgEl) return;

  msgEl.textContent = message;
  box.classList.remove("toast-hidden");
  box.classList.add("toast-visible");

  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    box.classList.remove("toast-visible");
    box.classList.add("toast-hidden");
  }, 3000);
}

function refreshIcons() {
  if (window.lucide && typeof window.lucide.createIcons === "function") {
    window.lucide.createIcons();
  }
}

function setConnectionStatus(mode) {
  const dot = document.getElementById("connection-dot");
  const label = document.getElementById("connection-label");
  const pill = document.getElementById("connection-pill");
  const banner = document.getElementById("demo-banner");

  if (mode === "firestore") {
    dot.className = "w-2 h-2 rounded-full bg-emerald-500 animate-pulse";
    label.textContent = "Live";
    pill.className = "flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-hsg-50 border border-hsg-200/70 text-[11px] font-semibold text-hsg-700";
    banner.classList.add("hidden");
  } else {
    dot.className = "w-2 h-2 rounded-full bg-amber-500";
    label.textContent = "Demo";
    pill.className = "flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200/80 text-[11px] font-semibold text-amber-800";
    banner.classList.remove("hidden");
  }
}

// ============================================================================
// LOKALER DEMO-SPEICHER (FALLBACK, FALLS FIREBASE NOCH NICHT KONFIGURIERT IST)
// ============================================================================
function loadDemoStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.DEMO_STATE);
    if (raw) {
      return JSON.parse(raw);
    }
  } catch {
    // ignorieren und neu initialisieren
  }

  const seeded = {
    passengers: [...INITIAL_PASSENGERS],
    rsvps: [...INITIAL_RSVPS],
    messages: [...INITIAL_MESSAGES]
  };
  localStorage.setItem(STORAGE_KEYS.DEMO_STATE, JSON.stringify(seeded));
  return seeded;
}

function persistDemoStore() {
  const payload = {
    passengers: state.passengers,
    rsvps: state.rsvps,
    messages: state.messages
  };
  localStorage.setItem(STORAGE_KEYS.DEMO_STATE, JSON.stringify(payload));
}

function activateLocalDemoMode() {
  state.useFirestore = false;
  setConnectionStatus("demo");
  const demo = loadDemoStore();
  state.passengers = demo.passengers;
  state.rsvps = demo.rsvps;
  state.messages = demo.messages;
  renderAll();
}

// ============================================================================
// FIRESTORE INITIALISIERUNG, DEMO-SEEDING & ECHTZEIT-LISTENER
// ============================================================================
async function seedFirestoreIfEmpty() {
  const passengersRef = collection(db, "trains", TRAIN_ID, "passengers");
  const rsvpsRef = collection(db, "events", EVENT_ID, "rsvps");
  const messagesRef = collection(db, "routes", ROUTE_ID, "messages");

  const [passSnap, rsvpSnap, msgSnap] = await Promise.all([
    getDocs(passengersRef),
    getDocs(rsvpsRef),
    getDocs(messagesRef)
  ]);

  const batch = writeBatch(db);
  let hasWrites = false;

  if (passSnap.empty) {
    INITIAL_PASSENGERS.forEach((p) => {
      batch.set(doc(passengersRef, p.userId), {
        userId: p.userId,
        name: p.name,
        study: p.study,
        intent: p.intent,
        station: p.station,
        isHost: p.isHost,
        joinedAtMs: p.joinedAtMs,
        joinedAt: serverTimestamp()
      });
    });
    hasWrites = true;
  }

  if (rsvpSnap.empty) {
    INITIAL_RSVPS.forEach((r) => {
      batch.set(doc(rsvpsRef, r.userId), {
        userId: r.userId,
        name: r.name,
        status: r.status,
        updatedAt: serverTimestamp()
      });
    });
    hasWrites = true;
  }

  if (msgSnap.empty) {
    INITIAL_MESSAGES.forEach((m) => {
      batch.set(doc(messagesRef, m.id), {
        userId: m.userId,
        authorName: m.authorName,
        isHost: m.isHost,
        text: m.text,
        createdAtMs: m.createdAtMs,
        createdAt: serverTimestamp()
      });
    });
    hasWrites = true;
  }

  if (hasWrites) {
    await batch.commit();
  }
}

async function initRealtimeData() {
  if (!state.useFirestore) {
    activateLocalDemoMode();
    return;
  }

  try {
    setConnectionStatus("firestore");
    await seedFirestoreIfEmpty();

    // 1. Live-Listener: Passagiere im Zug IC 1 (07:07)
    const passengersRef = collection(db, "trains", TRAIN_ID, "passengers");
    onSnapshot(
      passengersRef,
      (snapshot) => {
        state.passengers = snapshot.docs.map((d) => ({
          ...d.data(),
          userId: d.id
        }));
        renderHeuteTab();
        renderRouteStats();
      },
      (err) => {
        console.error("Firestore Passagiere-Fehler:", err);
        activateLocalDemoMode();
      }
    );

    // 2. Live-Listener: Stammtisch-RSVPs
    const rsvpsRef = collection(db, "events", EVENT_ID, "rsvps");
    onSnapshot(
      rsvpsRef,
      (snapshot) => {
        state.rsvps = snapshot.docs.map((d) => ({
          ...d.data(),
          userId: d.id
        }));
        renderStammtisch();
      },
      (err) => {
        console.error("Firestore RSVP-Fehler:", err);
      }
    );

    // 3. Live-Listener: Echtzeit-Streckenchat
    const messagesQuery = query(
      collection(db, "routes", ROUTE_ID, "messages"),
      orderBy("createdAtMs", "asc")
    );
    onSnapshot(
      messagesQuery,
      (snapshot) => {
        state.messages = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data()
        }));
        renderChat();
      },
      (err) => {
        console.error("Firestore Chat-Fehler:", err);
      }
    );
  } catch (error) {
    console.warn("Firestore nicht erreichbar – wechsle in den Demo-Modus:", error);
    activateLocalDemoMode();
  }
}

// ============================================================================
// DATEN-AKTIONEN (FIRESTORE + DEMO-FALLBACK)
// ============================================================================
function isCurrentUserOnBoard() {
  return state.passengers.some((p) => p.userId === state.userId);
}

async function toggleTrainCheckIn() {
  const alreadyOnBoard = isCurrentUserOnBoard();
  const intent = state.profile.intent;

  if (alreadyOnBoard) {
    // Austragen
    if (state.useFirestore) {
      await deleteDoc(doc(db, "trains", TRAIN_ID, "passengers", state.userId));
    } else {
      state.passengers = state.passengers.filter((p) => p.userId !== state.userId);
      persistDemoStore();
      renderHeuteTab();
      renderRouteStats();
    }
    showToast("Du hast dich aus dem IC 1 abgemeldet.");
    return;
  }

  // Eintragen
  const entry = {
    userId: state.userId,
    name: state.profile.name,
    study: state.profile.study,
    intent: intent,
    station: state.profile.station,
    isHost: Boolean(state.profile.isHost),
    joinedAtMs: Date.now()
  };

  if (state.useFirestore) {
    await setDoc(doc(db, "trains", TRAIN_ID, "passengers", state.userId), {
      ...entry,
      joinedAt: serverTimestamp()
    });
  } else {
    state.passengers = [...state.passengers, entry];
    persistDemoStore();
    renderHeuteTab();
    renderRouteStats();
  }

  if (intent === "mitfahren") {
    showToast("Du fährst anonym im Wagen 7 mit.");
  } else {
    showToast("Du sitzt jetzt im Wagen 7 dabei!");
  }
}

async function updateStammtischRsvp(newStatus) {
  const existing = state.rsvps.find((r) => r.userId === state.userId);
  const toggleOff = existing && existing.status === newStatus;

  if (toggleOff) {
    if (state.useFirestore) {
      await deleteDoc(doc(db, "events", EVENT_ID, "rsvps", state.userId));
    } else {
      state.rsvps = state.rsvps.filter((r) => r.userId !== state.userId);
      persistDemoStore();
      renderStammtisch();
    }
    showToast("Deine Stammtisch-Rückmeldung wurde entfernt.");
    return;
  }

  const rsvpData = {
    userId: state.userId,
    name: state.profile.name,
    status: newStatus
  };

  if (state.useFirestore) {
    await setDoc(doc(db, "events", EVENT_ID, "rsvps", state.userId), {
      ...rsvpData,
      updatedAt: serverTimestamp()
    });
  } else {
    const others = state.rsvps.filter((r) => r.userId !== state.userId);
    state.rsvps = [...others, rsvpData];
    persistDemoStore();
    renderStammtisch();
  }

  showToast(
    newStatus === "going"
      ? "Super – du bist beim Stammtisch dabei!"
      : "Als «Vielleicht» für den Stammtisch vorgemerkt."
  );
}

async function sendChatMessage(text) {
  const cleanText = text.trim();
  if (!cleanText) return;

  const messagePayload = {
    userId: state.userId,
    authorName: state.profile.name,
    isHost: Boolean(state.profile.isHost),
    text: cleanText,
    createdAtMs: Date.now()
  };

  if (state.useFirestore) {
    await addDoc(collection(db, "routes", ROUTE_ID, "messages"), {
      ...messagePayload,
      createdAt: serverTimestamp()
    });
  } else {
    state.messages = [
      ...state.messages,
      { id: "local-" + Date.now(), ...messagePayload }
    ];
    persistDemoStore();
    renderChat();
  }
}

async function saveUserProfile(updatedProfile) {
  state.profile = updatedProfile;
  saveProfileToLocalStorage(updatedProfile);
  renderProfileHeader();
  renderHeuteActionButton();

  const onBoard = isCurrentUserOnBoard();

  if (state.useFirestore) {
    try {
      await setDoc(
        doc(db, "users", state.userId),
        {
          ...updatedProfile,
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );

      // Falls Nutzer aktuell im Zug sitzt, Live-Eintrag sofort aktualisieren
      if (onBoard) {
        await setDoc(
          doc(db, "trains", TRAIN_ID, "passengers", state.userId),
          {
            userId: state.userId,
            name: updatedProfile.name,
            study: updatedProfile.study,
            intent: updatedProfile.intent,
            station: updatedProfile.station,
            isHost: Boolean(updatedProfile.isHost),
            joinedAtMs: Date.now(),
            joinedAt: serverTimestamp()
          },
          { merge: true }
        );
      }
    } catch (error) {
      console.error("Fehler beim Speichern in Firestore:", error);
    }
  } else if (onBoard) {
    state.passengers = state.passengers.map((p) =>
      p.userId === state.userId
        ? {
            ...p,
            name: updatedProfile.name,
            study: updatedProfile.study,
            intent: updatedProfile.intent,
            station: updatedProfile.station
          }
        : p
    );
    persistDemoStore();
    renderHeuteTab();
    renderRouteStats();
  }

  showToast("Dein Pendelprofil wurde gespeichert!");
}

// ============================================================================
// RENDER-FUNKTIONEN
// ============================================================================
function renderAll() {
  renderProfileHeader();
  populateProfileForm();
  renderHeuteTab();
  renderRouteStats();
  renderStammtisch();
  renderChat();
  refreshIcons();
}

function renderProfileHeader() {
  const initials = getInitials(state.profile.name);
  document.getElementById("header-avatar-btn").textContent = initials;
  document.getElementById("profile-avatar").textContent = initials;
  document.getElementById("profile-display-name").textContent = state.profile.name;
  document.getElementById("profile-display-study").textContent = state.profile.study;
}

function renderHeuteActionButton() {
  const btn = document.getElementById("toggle-checkin-btn");
  const statusBadge = document.getElementById("my-board-status-badge");
  const onBoard = isCurrentUserOnBoard();
  const intentInfo = INTENT_META[state.profile.intent] || INTENT_META.lernen;

  if (onBoard) {
    statusBadge.classList.remove("hidden");
    btn.className =
      "w-full py-3.5 px-4 rounded-2xl bg-emerald-400/20 border border-emerald-200/40 text-white font-bold text-sm hover:bg-emerald-400/30 active:scale-[0.985] transition flex items-center justify-center gap-2 relative z-10";
    btn.innerHTML = `
      <i data-lucide="check-circle-2" class="w-4 h-4 text-emerald-200"></i>
      <span>An Bord (${escapeHtml(intentInfo.label)}) · Aussteigen</span>
    `;
  } else {
    statusBadge.classList.add("hidden");
    btn.className =
      "w-full py-3.5 px-4 rounded-2xl bg-white text-hsg-800 font-bold text-sm shadow-md hover:bg-hsg-50 active:scale-[0.985] transition flex items-center justify-center gap-2 relative z-10";
    btn.innerHTML = `
      <i data-lucide="${intentInfo.icon}" class="w-4 h-4 text-hsg-700"></i>
      <span>${escapeHtml(intentInfo.actionText)}</span>
    `;
  }
  refreshIcons();
}

function renderHeuteTab() {
  const learnCount = state.passengers.filter((p) => p.intent === "lernen").length;
  const talkCount = state.passengers.filter((p) => p.intent === "reden").length;
  const silentCount = state.passengers.filter((p) => p.intent === "mitfahren").length;
  const totalCount = state.passengers.length;

  document.getElementById("count-lernen").textContent = String(learnCount);
  document.getElementById("count-reden").textContent = String(talkCount);
  document.getElementById("count-mitfahren").textContent = String(silentCount);
  document.getElementById("total-onboard-pill").textContent = `${totalCount} online`;

  renderHeuteActionButton();

  // Sichtbare Teilnehmende (Lernen & Reden) sortieren: Hosts zuerst, dann eigene Karte, dann nach Beitritt
  const visiblePassengers = state.passengers
    .filter((p) => p.intent !== "mitfahren")
    .sort((a, b) => {
      if (Boolean(b.isHost) !== Boolean(a.isHost)) return b.isHost ? 1 : -1;
      if (a.userId === state.userId) return -1;
      if (b.userId === state.userId) return 1;
      return (a.joinedAtMs || 0) - (b.joinedAtMs || 0);
    });

  const listEl = document.getElementById("passengers-list");
  let html = "";

  visiblePassengers.forEach((p) => {
    const meta = INTENT_META[p.intent] || INTENT_META.lernen;
    const isMe = p.userId === state.userId;

    html += `
      <article class="bg-white rounded-2xl p-3.5 border ${isMe ? "border-hsg-400 ring-1 ring-hsg-200" : "border-slate-200/80"} shadow-card transition hover:border-hsg-300">
        <div class="flex items-start justify-between gap-3">
          <div class="flex items-start gap-3 min-w-0">
            <div class="w-10 h-10 rounded-2xl ${meta.avatarClass} font-extrabold text-xs flex items-center justify-center shrink-0">
              ${escapeHtml(getInitials(p.name))}
            </div>
            <div class="min-w-0">
              <div class="flex items-center flex-wrap gap-1.5">
                <h3 class="text-sm font-bold text-slate-900 truncate">${escapeHtml(p.name)}</h3>
                ${
                  p.isHost
                    ? `<span class="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-hsg-700 text-white">
                        <i data-lucide="star" class="w-2.5 h-2.5 fill-current"></i>
                        Host
                      </span>`
                    : ""
                }
                ${
                  isMe
                    ? `<span class="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-hsg-100 text-hsg-800">Du</span>`
                    : ""
                }
              </div>
              <p class="text-xs text-slate-500 font-medium truncate mt-0.5">${escapeHtml(p.study)}</p>
              <p class="text-[11px] text-slate-500 flex items-center gap-1 mt-1.5">
                <i data-lucide="log-in" class="w-3 h-3 text-hsg-600 shrink-0"></i>
                <span>steigt <strong class="text-slate-700 font-semibold">${escapeHtml(p.station || "Zürich HB")}</strong> ein</span>
              </p>
            </div>
          </div>

          <span class="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full border ${meta.badgeClass} shrink-0">
            <i data-lucide="${meta.icon}" class="w-3 h-3"></i>
            ${escapeHtml(meta.label)}
          </span>
        </div>
      </article>
    `;
  });

  // Anonymisierte Darstellung für «Nur mitfahren»
  if (silentCount > 0) {
    const isMeSilent = state.passengers.some(
      (p) => p.userId === state.userId && p.intent === "mitfahren"
    );
    const labelText =
      silentCount === 1
        ? "1 Mitglied (Nur mitfahren · nicht sichtbar)"
        : `${silentCount} Mitglieder (Nur mitfahren · nicht sichtbar)`;

    html += `
      <div class="bg-slate-100/80 rounded-2xl px-4 py-3 border border-dashed border-slate-300/90 flex items-center justify-between gap-2.5">
        <div class="flex items-center gap-2.5 min-w-0">
          <div class="w-8 h-8 rounded-xl bg-white border border-slate-200 text-slate-500 flex items-center justify-center shrink-0">
            <i data-lucide="eye-off" class="w-4 h-4"></i>
          </div>
          <div class="min-w-0">
            <p class="text-xs font-semibold text-slate-600 leading-snug">${escapeHtml(labelText)}</p>
            ${
              isMeSilent
                ? `<p class="text-[10.5px] text-hsg-700 font-semibold mt-0.5">Du bist hier anonym mitgezählt.</p>`
                : ""
            }
          </div>
        </div>
      </div>
    `;
  }

  if (!html) {
    html = `
      <div class="bg-white rounded-2xl p-6 border border-slate-200/80 text-center space-y-1.5">
        <p class="text-sm font-bold text-slate-800">Noch niemand eingetragen</p>
        <p class="text-xs text-slate-500">Mach den Anfang und setz dich in den Wagen 7!</p>
      </div>
    `;
  }

  listEl.innerHTML = html;
  refreshIcons();
}

function renderRouteStats() {
  const learnOnBoard = state.passengers.filter((p) => p.intent === "lernen").length;
  // Basis-Community (38 Mitglieder, davon 9 regelmässig + live eingetragene Lernende)
  const displayLearnCount = 9 + learnOnBoard;
  document.getElementById("route-stat-learn").textContent = String(displayLearnCount);
}

function renderStammtisch() {
  const goingCount = state.rsvps.filter((r) => r.status === "going").length;
  const maybeCount = state.rsvps.filter((r) => r.status === "maybe").length;
  const myRsvp = state.rsvps.find((r) => r.userId === state.userId);

  document.getElementById("stammtisch-summary").textContent =
    `${goingCount} zugesagt · ${maybeCount} vielleicht`;

  const goingBtn = document.getElementById("rsvp-going-btn");
  const maybeBtn = document.getElementById("rsvp-maybe-btn");

  if (myRsvp && myRsvp.status === "going") {
    goingBtn.className =
      "py-2.5 px-3 rounded-xl border border-hsg-700 bg-hsg-700 text-white font-bold text-xs shadow-sm active:scale-[0.98] transition flex items-center justify-center gap-1.5";
  } else {
    goingBtn.className =
      "py-2.5 px-3 rounded-xl border border-slate-200 bg-white text-slate-700 font-bold text-xs hover:border-hsg-300 hover:bg-hsg-50 active:scale-[0.98] transition flex items-center justify-center gap-1.5";
  }

  if (myRsvp && myRsvp.status === "maybe") {
    maybeBtn.className =
      "py-2.5 px-3 rounded-xl border border-amber-500 bg-amber-500 text-white font-bold text-xs shadow-sm active:scale-[0.98] transition flex items-center justify-center gap-1.5";
  } else {
    maybeBtn.className =
      "py-2.5 px-3 rounded-xl border border-slate-200 bg-white text-slate-700 font-bold text-xs hover:border-amber-300 hover:bg-amber-50 active:scale-[0.98] transition flex items-center justify-center gap-1.5";
  }
}

function renderChat() {
  const container = document.getElementById("chat-messages");
  if (!state.messages.length) {
    container.innerHTML = `
      <div class="text-center text-xs text-slate-400 py-10">
        Noch keine Nachrichten. Schreib der Gruppe, in welchem Wagen du sitzt!
      </div>
    `;
    return;
  }

  const sorted = [...state.messages].sort(
    (a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0)
  );

  container.innerHTML = sorted
    .map((msg) => {
      const isMine = msg.userId === state.userId;
      const timeStr = formatTime(msg.createdAt || msg.createdAtMs);

      if (isMine) {
        return `
          <div class="flex flex-col items-end">
            <div class="flex items-center gap-1.5 mb-1 px-1">
              <span class="text-[10.5px] font-semibold text-slate-400">${escapeHtml(timeStr)}</span>
              <span class="text-[11px] font-bold text-hsg-700">Du</span>
            </div>
            <div class="max-w-[82%] bg-hsg-700 text-white rounded-2xl rounded-tr-sm px-3.5 py-2.5 text-xs leading-relaxed shadow-xs">
              ${escapeHtml(msg.text)}
            </div>
          </div>
        `;
      }

      return `
        <div class="flex flex-col items-start">
          <div class="flex items-center gap-1.5 mb-1 px-1">
            <span class="text-[11px] font-bold text-slate-800">${escapeHtml(msg.authorName)}</span>
            ${
              msg.isHost
                ? `<span class="text-[9.5px] font-bold px-1.5 py-0.2 bg-hsg-100 text-hsg-800 rounded-md">Host</span>`
                : ""
            }
            <span class="text-[10.5px] text-slate-400">${escapeHtml(timeStr)}</span>
          </div>
          <div class="max-w-[85%] bg-white border border-slate-200/80 text-slate-800 rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-xs leading-relaxed shadow-xs">
            ${escapeHtml(msg.text)}
          </div>
        </div>
      `;
    })
    .join("");

  container.scrollTop = container.scrollHeight;
}

function populateProfileForm() {
  document.getElementById("input-name").value = state.profile.name;
  document.getElementById("input-study").value = state.profile.study;
  document.getElementById("input-station").value = state.profile.station;
  document.getElementById("input-route").value = state.profile.route;
  document.getElementById("input-time-out").value = state.profile.timeOut;
  document.getElementById("input-time-back").value = state.profile.timeBack;

  // Wochentage markieren
  document.querySelectorAll(".day-btn").forEach((btn) => {
    const day = btn.dataset.day;
    const active = state.profile.days.includes(day);
    applyDayButtonStyle(btn, active);
  });

  // Absicht (Radio) markieren
  const radio = document.querySelector(
    `input[name="intent"][value="${state.profile.intent}"]`
  );
  if (radio) radio.checked = true;
}

function applyDayButtonStyle(btn, isActive) {
  btn.dataset.active = isActive ? "true" : "false";
  if (isActive) {
    btn.className =
      "day-btn py-2.5 rounded-xl text-xs font-bold border border-hsg-700 bg-hsg-700 text-white shadow-xs transition active:scale-95";
  } else {
    btn.className =
      "day-btn py-2.5 rounded-xl text-xs font-bold border border-slate-200 bg-slate-50 text-slate-600 hover:border-hsg-300 transition active:scale-95";
  }
}

// ============================================================================
// TAB-NAVIGATION & EVENT-LISTENER
// ============================================================================
function switchTab(tabName) {
  state.activeTab = tabName;

  document.querySelectorAll(".tab-panel").forEach((panel) => {
    panel.classList.toggle("active", panel.id === `view-${tabName}`);
  });

  document.querySelectorAll(".nav-btn").forEach((btn) => {
    const isActive = btn.dataset.tab === tabName;
    btn.classList.toggle("active", isActive);
  });

  const mainEl = document.getElementById("app-main");
  if (mainEl) mainEl.scrollTop = 0;

  if (tabName === "strecke") {
    const chatBox = document.getElementById("chat-messages");
    if (chatBox) chatBox.scrollTop = chatBox.scrollHeight;
  }

  refreshIcons();
}

function bindEvents() {
  // Bottom-Navigation
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  // Header-Avatar -> Profil öffnen
  document.getElementById("header-avatar-btn").addEventListener("click", () => {
    switchTab("profil");
  });

  // Quick-Link «Absicht ändern» in Tab 1 -> Profil öffnen
  document.getElementById("quick-change-intent-btn").addEventListener("click", () => {
    switchTab("profil");
  });

  // Demo-Banner schliessen
  document.getElementById("dismiss-demo-banner").addEventListener("click", () => {
    document.getElementById("demo-banner").classList.add("hidden");
  });

  // Tab 1: Ein-/Austragen für den Zug
  document.getElementById("toggle-checkin-btn").addEventListener("click", async () => {
    try {
      await toggleTrainCheckIn();
    } catch (err) {
      console.error(err);
      showToast("Verbindungsfehler – bitte erneut versuchen.");
    }
  });

  // Tab 2: Stammtisch-Buttons
  document.getElementById("rsvp-going-btn").addEventListener("click", () => {
    updateStammtischRsvp("going");
  });
  document.getElementById("rsvp-maybe-btn").addEventListener("click", () => {
    updateStammtischRsvp("maybe");
  });

  // Tab 2: Chat-Formular
  document.getElementById("chat-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = document.getElementById("chat-input");
    const text = input.value.trim();
    if (!text) return;

    input.value = "";
    try {
      await sendChatMessage(text);
    } catch (err) {
      console.error(err);
      showToast("Nachricht konnte nicht gesendet werden.");
    }
  });

  // Tab 3: Wochentags-Buttons umschalten
  document.querySelectorAll(".day-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextState = btn.dataset.active !== "true";
      applyDayButtonStyle(btn, nextState);
    });
  });

  // Tab 3: Profil speichern
  document.getElementById("profile-form").addEventListener("submit", async (e) => {
    e.preventDefault();

    const selectedDays = Array.from(document.querySelectorAll(".day-btn"))
      .filter((btn) => btn.dataset.active === "true")
      .map((btn) => btn.dataset.day);

    const selectedIntentEl = document.querySelector('input[name="intent"]:checked');

    const updatedProfile = {
      ...state.profile,
      name: document.getElementById("input-name").value.trim() || "Lea B.",
      study: document.getElementById("input-study").value.trim() || "BWL, 3. Semester",
      station: document.getElementById("input-station").value,
      route: document.getElementById("input-route").value,
      days: selectedDays.length > 0 ? selectedDays : ["Di"],
      timeOut: document.getElementById("input-time-out").value || "07:07",
      timeBack: document.getElementById("input-time-back").value || "16:53",
      intent: selectedIntentEl ? selectedIntentEl.value : "lernen"
    };

    await saveUserProfile(updatedProfile);
  });
}

// ============================================================================
// APP STARTEN
// ============================================================================
document.addEventListener("DOMContentLoaded", () => {
  bindEvents();
  renderProfileHeader();
  populateProfileForm();
  refreshIcons();
  initRealtimeData();
});
