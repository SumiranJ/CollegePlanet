import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import type { Firestore } from "firebase-admin/firestore";
import { SECURITY_COLLECTIONS, type CaptchaUsedDoc } from "@/types/auth";

/**
 * A small self-hosted math CAPTCHA (Sprint 3). No outside account, API key or script.
 *
 * 1. createChallenge() picks a question like "7 + 4 = ?" and draws it as an SVG image made of
 *    wobbly line strokes (no <text>), so a script can't just read the answer out of the page.
 * 2. The browser gets the image and a signed token. The token holds a challenge id, an expiry
 *    and an HMAC of the answer: never the answer itself.
 * 3. verify() checks the signature, the expiry and the answer, then records the challenge id in
 *    Firestore so each challenge works once.
 *
 * Server-only (uses node:crypto and Firestore).
 */
export const CAPTCHA_TTL_SECONDS = 5 * 60;

export interface CaptchaChallenge {
  token: string;
  /** data:image/svg+xml URL for an <img>. */
  image: string;
  expiresInSeconds: number;
}

export interface CaptchaQuestion {
  text: string;
  answer: number;
}

function captchaSecret(): string {
  return `captcha|${process.env.SESSION_SECRET ?? "dev-only-secret-change-me-collegeplanet"}`;
}

/** A question whose answer is a whole number from 0 to 81. */
export function makeQuestion(rand: (min: number, max: number) => number = randomInt): CaptchaQuestion {
  const op = ["+", "-", "x"][rand(0, 3)];
  let a = rand(2, 10);
  let b = rand(2, 10);
  if (op === "-" && b > a) [a, b] = [b, a];
  const answer = op === "+" ? a + b : op === "-" ? a - b : a * b;
  return { text: `${a} ${op} ${b} = ?`, answer };
}

// Each glyph is a set of strokes on a 10 x 16 grid.
type Stroke = [number, number][];
const GLYPHS: Record<string, Stroke[]> = {
  "0": [[[0, 0], [10, 0], [10, 16], [0, 16], [0, 0]], [[2, 13], [8, 3]]],
  "1": [[[2, 3], [6, 0], [6, 16]], [[2, 16], [10, 16]]],
  "2": [[[0, 0], [10, 0], [10, 8], [0, 8], [0, 16], [10, 16]]],
  "3": [[[0, 0], [10, 0], [10, 16], [0, 16]], [[2, 8], [10, 8]]],
  "4": [[[0, 0], [0, 9], [10, 9]], [[8, 2], [8, 16]]],
  "5": [[[10, 0], [0, 0], [0, 8], [10, 8], [10, 16], [0, 16]]],
  "6": [[[10, 0], [0, 0], [0, 16], [10, 16], [10, 8], [0, 8]]],
  "7": [[[0, 0], [10, 0], [4, 16]]],
  "8": [[[0, 0], [10, 0], [10, 16], [0, 16], [0, 0]], [[0, 8], [10, 8]]],
  "9": [[[10, 8], [0, 8], [0, 0], [10, 0], [10, 16], [0, 16]]],
  "+": [[[0, 8], [10, 8]], [[5, 3], [5, 13]]],
  "-": [[[1, 8], [9, 8]]],
  x: [[[1, 3], [9, 13]], [[9, 3], [1, 13]]],
  "=": [[[0, 5], [10, 5]], [[0, 11], [10, 11]]],
  "?": [[[0, 3], [2, 0], [10, 0], [10, 7], [5, 9], [5, 12]], [[5, 15], [5, 16]]],
};

/** Draws the question as strokes with random jitter, tilt and noise lines. */
export function renderQuestionSvg(text: string, rand: () => number = Math.random): string {
  const width = 260;
  const height = 72;
  const jitter = (n: number, amount: number) => n + (rand() - 0.5) * amount;
  const colors = ["#15233b", "#005035", "#3b2f63", "#5a3d10"];
  const parts: string[] = [];

  for (let i = 0; i < 7; i++) {
    const y1 = rand() * height;
    const y2 = rand() * height;
    parts.push(
      `<path d="M0 ${y1.toFixed(1)} Q${(width / 2).toFixed(0)} ${(rand() * height).toFixed(1)} ${width} ${y2.toFixed(1)}" stroke="${colors[i % colors.length]}" stroke-opacity="0.35" stroke-width="${(1 + rand()).toFixed(1)}" fill="none"/>`,
    );
  }

  let x = 16;
  for (const ch of text.replace(/ /g, "")) {
    const strokes = GLYPHS[ch];
    if (!strokes) continue;
    const scale = jitter(2.8, 0.4);
    const angle = jitter(0, 24);
    const top = jitter(12, 8);
    const d = strokes
      .map((s) => s.map(([px, py], i) => `${i ? "L" : "M"}${jitter(px, 1.2).toFixed(1)} ${jitter(py, 1.2).toFixed(1)}`).join(" "))
      .join(" ");
    parts.push(
      `<path transform="translate(${x.toFixed(1)} ${top.toFixed(1)}) rotate(${angle.toFixed(1)} 5 8) scale(${scale.toFixed(2)} ${(scale * 0.95).toFixed(2)})" d="${d}" stroke="${colors[Math.floor(rand() * colors.length)]}" stroke-width="${(2.6 + rand() * 0.8).toFixed(1)}" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
    );
    x += 10 * scale + jitter(14, 6);
  }

  for (let i = 0; i < 40; i++) {
    parts.push(`<circle cx="${(rand() * width).toFixed(1)}" cy="${(rand() * height).toFixed(1)}" r="${(rand() * 1.4 + 0.4).toFixed(1)}" fill="#5b6678" fill-opacity="0.5"/>`);
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#f4f6f8"/>${parts.join("")}</svg>`;
}

function answerMac(challengeId: string, answer: string): Buffer {
  return createHmac("sha256", captchaSecret()).update(`${challengeId}:${answer.trim()}`).digest();
}

function signingKey(): Uint8Array {
  return new Uint8Array(createHash("sha256").update(captchaSecret()).digest());
}

export class CaptchaService {
  constructor(
    private readonly db: Firestore,
    private readonly now: () => number = Date.now,
  ) {}

  /** A new question image and the token the browser sends back with the answer. */
  async createChallenge(question: CaptchaQuestion = makeQuestion()): Promise<CaptchaChallenge> {
    const challengeId = randomBytes(12).toString("hex");
    const iat = Math.floor(this.now() / 1000);
    const token = await new SignJWT({ mac: answerMac(challengeId, String(question.answer)).toString("base64url") })
      .setProtectedHeader({ alg: "HS256" })
      .setJti(challengeId)
      .setIssuedAt(iat)
      .setExpirationTime(iat + CAPTCHA_TTL_SECONDS)
      .sign(signingKey());
    const svg = renderQuestionSvg(question.text);
    return {
      token,
      image: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`,
      expiresInSeconds: CAPTCHA_TTL_SECONDS,
    };
  }

  /**
   * True when the answer is right, the token is genuine and unexpired, and this challenge
   * hasn't been used before. A challenge is used up by any check, right or wrong.
   */
  async verify(token: string | undefined, answer: string | undefined): Promise<boolean> {
    if (!token || !answer || !/^\s*-?\d{1,3}\s*$/.test(answer)) return false;
    let challengeId: string;
    let mac: string;
    try {
      const { payload } = await jwtVerify(token, signingKey(), { currentDate: new Date(this.now()) });
      challengeId = String(payload.jti ?? "");
      mac = String(payload.mac ?? "");
    } catch {
      return false;
    }
    if (!/^[a-f0-9]{24}$/.test(challengeId)) return false;

    // One use per challenge: create() fails if the id is already recorded.
    try {
      const used: CaptchaUsedDoc = { usedAt: this.now(), expiresAt: new Date(this.now() + CAPTCHA_TTL_SECONDS * 1000) };
      await this.db.collection(SECURITY_COLLECTIONS.captchaUsed).doc(challengeId).create(used);
    } catch (err) {
      if ((err as { code?: number }).code === 6) return false; // ALREADY_EXISTS
      throw err;
    }

    const expected = Buffer.from(mac, "base64url");
    const actual = answerMac(challengeId, String(Number(answer)));
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }
}
