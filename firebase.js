// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
import env from "dotenv";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: "collegeplanet-2e87a.firebaseapp.com",
  projectId: "collegeplanet-2e87a",
  storageBucket: "collegeplanet-2e87a.firebasestorage.app",
  messagingSenderId: "1075050459581",
  appId: "1:1075050459581:web:d96e0e2b1d2aa00006e2d4",
  measurementId: "G-3V5SWMJWHG"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);