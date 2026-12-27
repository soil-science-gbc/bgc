import { FirebaseAuthentication } from "@capacitor-firebase/authentication";

export async function signInWithGoogle() {
  return FirebaseAuthentication.signInWithGoogle({ useCredentialManager: false });
}
