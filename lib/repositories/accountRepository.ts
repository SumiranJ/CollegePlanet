import type { Firestore } from "firebase-admin/firestore";
import { FieldValue } from "firebase-admin/firestore";
import { RepositoryError } from "@/lib/repositories/errors";
import { SECURITY_COLLECTIONS, type AccountDoc, type PublicStudent } from "@/types/auth";
import { COLLECTIONS } from "@/types/roadmap";

export interface NewAccount {
  username: string;
  email: string;
  name: string;
  major: string;
  passwordHash: string;
}

export function usernameKey(username: string): string {
  return username.trim().toLowerCase();
}

export function toPublicStudent(doc: AccountDoc): PublicStudent {
  return { id: doc.uid, username: doc.username, name: doc.name, email: doc.email, major: doc.major };
}

/**
 * Student login accounts (Sprint 3). Stored at accounts/{lowercase username} with only a bcrypt
 * hash of the student's CollegePlanet password. Server-only: firestore.rules deny all client access.
 */
export class AccountRepository {
  constructor(
    private readonly db: Firestore,
    private readonly now: () => number = Date.now,
  ) {}

  private ref(username: string) {
    return this.db.collection(SECURITY_COLLECTIONS.accounts).doc(usernameKey(username));
  }

  async findByUsername(username: string): Promise<AccountDoc | null> {
    if (!usernameKey(username)) return null;
    const snap = await this.ref(username).get();
    return snap.exists ? (snap.data() as AccountDoc) : null;
  }

  /**
   * Creates an account and the student's users/{uid} profile in one transaction.
   * Fails with already-exists when the username or school email is taken.
   */
  async createAccount(input: NewAccount): Promise<PublicStudent> {
    const accountRef = this.ref(input.username);
    const email = input.email.trim().toLowerCase();
    const userRef = this.db.collection(COLLECTIONS.users).doc();
    const now = this.now();
    const doc: AccountDoc = {
      uid: userRef.id,
      username: usernameKey(input.username),
      email,
      name: input.name.trim(),
      major: input.major.trim(),
      passwordHash: input.passwordHash,
      createdAt: now,
      passwordChangedAt: now,
    };

    await this.db.runTransaction(async (tx) => {
      const [existing, sameEmail] = await Promise.all([
        tx.get(accountRef),
        tx.get(this.db.collection(SECURITY_COLLECTIONS.accounts).where("email", "==", email).limit(1)),
      ]);
      if (existing.exists) {
        throw new RepositoryError("already-exists", "That username is taken.", { username: "That username is taken. Pick another." });
      }
      if (!sameEmail.empty) {
        throw new RepositoryError("already-exists", "That email already has an account.", { email: "That email already has an account. Log in instead." });
      }
      tx.create(accountRef, doc);
      tx.set(userRef, {
        username: doc.username,
        name: doc.name,
        email: doc.email,
        major: doc.major,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    });
    return toPublicStudent(doc);
  }
}
