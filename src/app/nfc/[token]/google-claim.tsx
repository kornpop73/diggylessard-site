"use client";

import Image from "next/image";
import { FormEvent, useState } from "react";
import { DISCLOSURE } from "@/lib/nfc-copy";
import styles from "../nfc.module.css";

export default function GoogleClaim({ token, storage }: { token: string; storage: string }) {
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(`/api/nfc/tags/${token}/google`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ instagram: form.get("instagram"), acceptUpdates: true }) });
      const body = await response.json();
      if (response.ok && typeof body.url === "string") { window.location.assign(body.url); return; }
      setMessage(body.error || "Couldn’t start Google sign-in. Please try again.");
    } catch { setMessage("Couldn’t connect. Please try again."); }
    setPending(false);
  }
  return <form onSubmit={submit} aria-describedby="google-disclosure google-storage">
    <p className={styles.note}>Continue with Google and we’ll use your Google name and verified email — nothing to type.</p>
    <label htmlFor="google-instagram">Instagram handle <span className={styles.note}>(optional)</span></label>
    <input id="google-instagram" name="instagram" type="text" autoComplete="off" placeholder="@yourhandle" maxLength={31} pattern="@?[A-Za-z0-9_.]{1,30}" />
    <p id="google-disclosure" className={styles.note}>{DISCLOSURE}</p>
    <p id="google-storage" className={styles.note}>Your Google name, verified email, Google account ID and optional Instagram handle are saved with this tag’s record in {storage}. They are not stored on the NFC tag or shown to other visitors.</p>
    <button className={styles.googleButton} type="submit" disabled={pending}>
      <Image src="/google-g.png" width={20} height={20} alt="" />
      <span>{pending ? "Opening Google…" : "Continue with Google"}</span>
    </button>
    <p role="status" aria-live="polite">{message}</p>
  </form>;
}
