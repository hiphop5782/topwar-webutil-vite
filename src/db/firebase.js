import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";

// Analytics is not initialised here: events go to the AdSense-linked gtag property (see utils/analytics.js).
const firebaseConfig = {
  apiKey: "AIzaSyDKCQNjdwQJcafaFmlMP7YmNvw1Tm7W2pQ",
  authDomain: "topwar-helper.firebaseapp.com",
  projectId: "topwar-helper",
  storageBucket: "topwar-helper.firebasestorage.app",
  messagingSenderId: "129955976900",
  appId: "1:129955976900:web:298b4c48a483db6b21db91",
};

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app);
