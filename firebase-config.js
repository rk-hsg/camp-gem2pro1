// Firebase v11+ Modular SDK via Google CDN (kein Build-Step nötig)
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js";

/**
 * Ersetze diese Werte durch die Web-App-Konfiguration aus deiner Firebase Console
 * (Projekteinstellungen -> Deine Apps -> Web-App hinzufügen).
 */
export const firebaseConfig = {
  apiKey: "DEIN_FIREBASE_API_KEY",
  authDomain: "DEIN_PROJEKT.firebaseapp.com",
  projectId: "DEIN_PROJEKT_ID",
  storageBucket: "DEIN_PROJEKT.firebasestorage.app",
  messagingSenderId: "DEINE_SENDER_ID",
  appId: "DEINE_APP_ID"
};

// Prüft, ob bereits echte Firebase-Zugangsdaten eingetragen wurden
export const isFirebaseConfigured =
  Boolean(firebaseConfig.apiKey) &&
  !firebaseConfig.apiKey.startsWith("DEIN_") &&
  Boolean(firebaseConfig.projectId) &&
  !firebaseConfig.projectId.startsWith("DEIN_");

let app = null;
let db = null;

if (isFirebaseConfigured) {
  app = initializeApp(firebaseConfig);
  db = getFirestore(app);
}

export { app, db };
