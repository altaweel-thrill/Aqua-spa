import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

const [email, role] = process.argv.slice(2);
const projectId = process.env.FIREBASE_PROJECT_ID;

if (!email || !["manager", "reception"].includes(role) || !projectId) {
  console.error("Provide FIREBASE_PROJECT_ID and run: node --env-file=.env.local scripts/set-role.mjs EMAIL manager|reception");
  process.exit(1);
}

initializeApp({ projectId, credential: applicationDefault() });
const auth = getAuth();
const user = await auth.getUserByEmail(email);
await auth.setCustomUserClaims(user.uid, { ...user.customClaims, role });
console.log("Updated staff role for", email);
