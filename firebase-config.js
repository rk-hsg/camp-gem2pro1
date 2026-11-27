// Firebase v11+ Modular SDK via Google CDN (kein Build-Step nötig)
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js";

/**
 * Ersetze diese Werte durch die Web-App-Konfiguration aus deiner Firebase Console
 * (Projekteinstellungen -> Deine Apps -> Web-App hinzufügen).
 */
export const firebaseConfig = {
  apiKey: "AIzaSyDzLsNwCtGYlu_eaQLm9DGJfyT8l-pPE3U",
  authDomain: "camp-gem2pro1.firebaseapp.com",
  projectId: "camp-gem2pro1",
  storageBucket: "camp-gem2pro1.firebasestorage.app",
  messagingSenderId: "334896507936",
  appId: "1:334896507936:web:0e452358e97f388461e045"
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
